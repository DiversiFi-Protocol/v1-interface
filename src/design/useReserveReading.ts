// The live reserve reading behind the reserve bar (src/design/ReserveBar.tsx), over the basket `useBasketCoins` names.
import { useMemo } from 'react';

import { formatUnits } from 'viem';

import { DECIMAL_SCALE } from '@/constants/tokens';

import { useReserveFigures } from '@/hooks/ReserveManager/useReserveFigures';

import { type Coin, FIXED_BASKET, largestRemainder } from './coinData';
import { useBasketCoins } from './useBasketCoins';

/** `coins` is known before any figure is. Only a `live` reading has figures and a time, so no other can show them. */
export type ReserveReading =
  | { mode: 'loading' | 'unavailable'; coins: Coin[] }
  | {
      mode: 'live';
      coins: Coin[];
      /** In the order of `coins`: held dollars, and the target and current shares in percent. */
      figures: { held: number; target: number; current: number }[];
      total: number;
      readAt: number;
    };

const NO_COINS: Coin[] = [];

/**
 * Per-coin held dollars, current and target shares (one decimal, totalling 100), in the basket's order: brand order
 * on the v1 BackingPool, the reserve manager's own order on v2. `coins` is empty while a v2 basket is still being read.
 * It draws the same round of reads as the reserve figures under the screen (`useReserveFigures`), so the two agree.
 */
export function useReserveReading(): ReserveReading {
  const coins = useBasketCoins() ?? NO_COINS;
  const { rows, composition, readAt, isLoading } = useReserveFigures(FIXED_BASKET);

  return useMemo(() => {
    const rowBy = new Map(rows?.map((row) => [row.address.toLowerCase(), row]));
    const read = coins.flatMap(({ asset }) => {
      const row = rowBy.get(asset.address.toLowerCase());
      return row?.heldScaled == null || row.targetShare == null
        ? []
        : [
            {
              held: Number(formatUnits(row.heldScaled, DECIMAL_SCALE)),
              targetShare: row.targetShare,
            },
          ];
    });
    // One unread coin would shift every other coin's share, so the bar has all of its figures or none.
    if (
      rows == null ||
      readAt == null ||
      composition === 'unavailable' ||
      read.length !== coins.length
    ) {
      return { mode: isLoading ? 'loading' : 'unavailable', coins };
    }
    const current = largestRemainder(read.map(({ held }) => held));
    const target = largestRemainder(read.map(({ targetShare }) => targetShare));
    return {
      mode: 'live',
      coins,
      figures: read.map(({ held }, i) => ({ held, target: target[i], current: current[i] })),
      total: read.reduce((sum, { held }) => sum + held, 0),
      readAt,
    };
  }, [coins, rows, composition, readAt, isLoading]);
}
