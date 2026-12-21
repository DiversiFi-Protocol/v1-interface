// The live reserve reading behind the reserve bar (src/design/ReserveBar.tsx), from the client's read-only hooks
// (usePoolReserves, useAssets) over the basket `useBasketCoins` names.
import { useEffect, useMemo, useState } from 'react';

import { useGetAssetParamsForAllAssets } from '@/hooks/BackingPool/useAssets';
import {
  useAllAssetScaledReserves,
  useGetTotalScaledReserves,
} from '@/hooks/BackingPool/usePoolReserves';

import { type Coin, largestRemainder } from './coinData';
import { useBasketCoins } from './useBasketCoins';

export type ReserveMode = 'loading' | 'live' | 'unavailable';
export type ReserveReading = {
  coins: { coin: Coin; t: string; held: number; target: number; current: number }[];
  total: number;
  readAt: number;
};

const NO_COINS: Coin[] = [];

/**
 * Per-coin held dollars, current and target shares (one decimal, totalling 100), in the basket's order: brand order
 * on the v1 BackingPool, the reserve manager's own order on v2. Empty while a v2 basket is still being read.
 */
export function useReserveReading(): { reading: ReserveReading; mode: ReserveMode } {
  const coins = useBasketCoins() ?? NO_COINS;
  const assets = useMemo(() => coins.map((c) => c.asset), [coins]);
  const { scaledReserves, isError } = useAllAssetScaledReserves(assets);
  const { totalScaledReserves } = useGetTotalScaledReserves();
  const params = useGetAssetParamsForAllAssets(assets);
  const [readAt, setReadAt] = useState(() => Date.now());
  useEffect(() => setReadAt(Date.now()), [scaledReserves, totalScaledReserves]);

  return useMemo(() => {
    const heldBy = new Map(
      (scaledReserves ?? []).map((r) => [r.address.toLowerCase(), Number(r.amount) || 0])
    );
    const targetBy = new Map(
      assets.map((a, i) => [a.address.toLowerCase(), params.data?.[i]?.targetAllocation ?? 0])
    );
    const held = coins.map((c) => heldBy.get(c.asset.address.toLowerCase()) ?? 0);
    const current = largestRemainder(held);
    const target = largestRemainder(
      coins.map((c) => targetBy.get(c.asset.address.toLowerCase()) ?? 0)
    );
    const loaded = !!scaledReserves && held.some((h) => h > 0);
    return {
      reading: {
        coins: coins.map((c, i) => ({
          coin: c,
          t: c.t,
          held: held[i],
          target: target[i],
          current: loaded ? current[i] : c.s,
        })),
        total: Number(totalScaledReserves) || held.reduce((a, b) => a + b, 0),
        readAt,
      },
      mode: loaded ? 'live' : isError ? 'unavailable' : 'loading',
    };
  }, [coins, assets, scaledReserves, totalScaledReserves, params.data, isError, readAt]);
}
