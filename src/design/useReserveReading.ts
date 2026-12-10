// The live reserve reading behind the reserve bar (src/design/ReserveBar.tsx), from the client's read-only hooks
// (usePoolReserves, useAssets).
import { useEffect, useMemo, useState } from 'react';

import { SUPPORTED_RESERVE_ASSETS } from '@/constants/tokens';

import { useGetAssetParamsForAllAssets } from '@/hooks/BackingPool/useAssets';
import {
  useAllAssetScaledReserves,
  useGetTotalScaledReserves,
} from '@/hooks/BackingPool/usePoolReserves';

import { COINS, largestRemainder } from './coinData';

export type ReserveMode = 'loading' | 'live' | 'unavailable';
export type ReserveReading = {
  coins: { t: string; held: number; target: number; current: number }[];
  total: number;
  readAt: number;
};

/** Per-coin held dollars, current and target shares (one decimal, totalling 100), in brand order. */
export function useReserveReading(): { reading: ReserveReading; mode: ReserveMode } {
  const { scaledReserves, isError } = useAllAssetScaledReserves();
  const { totalScaledReserves } = useGetTotalScaledReserves();
  const params = useGetAssetParamsForAllAssets();
  const [readAt, setReadAt] = useState(() => Date.now());
  useEffect(() => setReadAt(Date.now()), [scaledReserves, totalScaledReserves]);

  return useMemo(() => {
    const heldBy = new Map(
      (scaledReserves ?? []).map((r) => [r.address.toLowerCase(), Number(r.amount) || 0])
    );
    const targetBy = new Map(
      SUPPORTED_RESERVE_ASSETS.map((a, i) => [
        a.address.toLowerCase(),
        params.data?.[i]?.targetAllocation ?? 0,
      ])
    );
    const held = COINS.map((c) => heldBy.get(c.asset.address.toLowerCase()) ?? 0);
    const current = largestRemainder(held);
    const target = largestRemainder(
      COINS.map((c) => targetBy.get(c.asset.address.toLowerCase()) ?? 0)
    );
    const loaded = !!scaledReserves && held.some((h) => h > 0);
    return {
      reading: {
        coins: COINS.map((c, i) => ({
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
  }, [scaledReserves, totalScaledReserves, params.data, isError, readAt]);
}
