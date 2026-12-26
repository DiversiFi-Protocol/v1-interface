import { useMemo } from 'react';

import { type Address, type ContractFunctionParameters, erc20Abi } from 'viem';
import { useReadContracts } from 'wagmi';

import IBackingPool from '@/abi/IBackingPool';
import { reserveManagerAbi } from '@/abi/reserveManager';
import { RESERVE_MANAGER_ADDRESS, RESERVE_MANAGER_IS_V2 } from '@/constants/contracts';
import { LIVE_FIGURE_MAX_AGE_MS, POLL_INTERVAL_MS } from '@/constants/polling';
import { INDEX_TOKEN, type SupportedAsset } from '@/constants/tokens';

import { type AllocationDrift, allocationDrift } from './allocationDrift';
import { useReserveAssets } from './useReserveAssets';

const Q88 = 2 ** 88;

export type ReserveRow = SupportedAsset & {
  /** What the reserve holds of it, at DECIMAL_SCALE. Undefined while unread. */
  heldScaled?: bigint;
  targetAllocationQ88?: bigint;
  /** The target as a fraction, 0 to 1. */
  targetShare?: number;
  /** Its share of the coins the reserve holds, 0 to 1. Undefined when it cannot be known. */
  share?: number;
};

export type ReserveFigures = {
  rows: ReserveRow[] | undefined;
  /** Whether the basket itself could not be read. */
  basketUnread: boolean;
  /** Backing: the coins held plus, on v2, what is lent out. */
  totalScaled?: bigint;
  /** The coins held, which every share and target is measured against. The v1 pool lends nothing, so its total. */
  availableScaled?: bigint;
  supply?: bigint;
  /** Backing no DFiUSD claims (`getSurplus`). Only the v2 reserve manager has it. */
  surplusScaled?: bigint;
  /** `ready` accounts for every asset; `empty` means the reserve holds nothing. */
  composition: 'ready' | 'empty' | 'unavailable';
  /** Undefined until everything it needs has read. */
  drift: AllocationDrift | undefined;
  /** When the latest round answered, in milliseconds. Undefined while unread or too old to call live. */
  readAt: number | undefined;
  /** Whether an answer is on its way with nothing recent to show. False once a read has failed, until one succeeds. */
  isLoading: boolean;
};

/**
 * Every figure the reserve page draws, from one round of reads, so the total, each coin's holding and the supply are
 * of the same moment. `fixedBasket` is the v1 pool's basket; on v2 the basket is the reserve manager's own, read live.
 *
 * Shares are of the coins held (`getAvailableReservesScaled` on v2), not of the total backing, which on v2 also
 * counts what is lent out: the targets are sized against the coins held, and the backing bar beside the swap panel
 * measures the same way, so the two never show different splits.
 */
export function useReserveFigures(fixedBasket: readonly SupportedAsset[]): ReserveFigures {
  const live = useReserveAssets();
  const assets: readonly SupportedAsset[] | undefined = RESERVE_MANAGER_IS_V2
    ? live.reserveAssets
    : fixedBasket;

  const manager = { address: RESERVE_MANAGER_ADDRESS, abi: reserveManagerAbi } as const;
  const wide: ContractFunctionParameters[] = [
    { ...manager, functionName: 'getTotalReservesScaled' },
    { address: INDEX_TOKEN.address, abi: erc20Abi, functionName: 'totalSupply' },
    ...(RESERVE_MANAGER_IS_V2
      ? [
          { ...manager, functionName: 'getAvailableReservesScaled' },
          { ...manager, functionName: 'getSurplus' },
        ]
      : []),
  ];
  const perAsset: ContractFunctionParameters[] = (assets ?? []).flatMap(({ address }) => [
    { ...manager, functionName: 'getSpecificReservesScaled', args: [address] },
    // The v2 basket read already carries each target.
    ...(RESERVE_MANAGER_IS_V2
      ? []
      : [
          {
            address: RESERVE_MANAGER_ADDRESS as Address,
            abi: IBackingPool,
            functionName: 'getAssetParams',
            args: [address],
          },
        ]),
  ]);

  const query = useReadContracts({
    contracts: [...wide, ...perAsset],
    query: {
      refetchInterval: POLL_INTERVAL_MS.brisk,
      refetchIntervalInBackground: true,
      staleTime: LIVE_FIGURE_MAX_AGE_MS,
      // Offline, a round fails like one to an unreachable node. The default pauses it with the last figures in place,
      // and they would pass for read again from the moment the browser is online until the next answer.
      networkMode: 'always',
      // Not `true`, which skips a round that is not stale yet, as the one that just failed offline never is.
      refetchOnReconnect: 'always',
      // The last figures stay up while a changed basket is read.
      placeholderData: (previous) => previous,
    },
  });

  const { data, dataUpdatedAt } = query;
  // Also true while nothing has been read for this basket, placeholder figures included.
  const outdated = query.isStale || live.isStale;
  const liveAssets = live.reserveAssets;

  return useMemo(() => {
    const read = <T>(index: number) => {
      const entry = data?.[index];
      return entry?.status === 'success' ? (entry.result as T) : undefined;
    };
    const totalScaled = read<bigint>(0);
    const supply = read<bigint>(1);
    const availableScaled = RESERVE_MANAGER_IS_V2 ? read<bigint>(2) : totalScaled;
    const surplusScaled = RESERVE_MANAGER_IS_V2 ? read<bigint>(3) : undefined;
    const wideCount = RESERVE_MANAGER_IS_V2 ? 4 : 2;
    const perAssetCount = RESERVE_MANAGER_IS_V2 ? 1 : 2;
    // A read made for another basket is never laid over this one.
    const matches = data?.length === wideCount + (assets?.length ?? 0) * perAssetCount;

    const held = (assets ?? []).map((asset, index) => {
      const at = wideCount + index * perAssetCount;
      const heldScaled = matches ? read<bigint>(at) : undefined;
      const targetAllocationQ88 = RESERVE_MANAGER_IS_V2
        ? liveAssets?.[index]?.targetAllocationQ88
        : matches
          ? read<{ targetAllocation: bigint }>(at + 1)?.targetAllocation
          : undefined;
      return { ...asset, heldScaled, targetAllocationQ88 };
    });

    const allHeld = held.every(({ heldScaled }) => heldScaled != null);
    const heldSum = held.reduce((sum, { heldScaled }) => sum + (heldScaled ?? 0n), 0n);
    // The total and the coins disagreeing about whether anything is held is unknowable, not empty.
    const agrees =
      availableScaled != null && (!allHeld || (availableScaled === 0n) === (heldSum === 0n));
    const composition: ReserveFigures['composition'] =
      assets == null || !allHeld || !agrees ? 'unavailable' : heldSum === 0n ? 'empty' : 'ready';

    const rows =
      assets == null
        ? undefined
        : held.map((row) => ({
            ...row,
            targetShare:
              row.targetAllocationQ88 == null ? undefined : Number(row.targetAllocationQ88) / Q88,
            share:
              composition === 'empty'
                ? 0
                : row.heldScaled == null || !agrees || availableScaled === 0n
                  ? undefined
                  : Number(row.heldScaled) / Number(availableScaled),
          }));

    const complete = held.every(
      ({ heldScaled, targetAllocationQ88 }) => heldScaled != null && targetAllocationQ88 != null
    );
    const drift =
      held.length === 0 || availableScaled == null || !complete
        ? undefined
        : allocationDrift({
            availableScaled,
            assets: held.map((row) => ({
              address: row.address,
              symbol: row.symbol,
              decimals: row.decimals,
              targetAllocationQ88: row.targetAllocationQ88 as bigint,
              heldScaled: row.heldScaled as bigint,
            })),
          });

    const basketUnread = RESERVE_MANAGER_IS_V2 && live.isError && liveAssets == null;
    // An unreachable node does not make the query an error: the batch succeeds with every entry marked failed.
    const readFailed = live.isError || (data?.some(({ status }) => status === 'failure') ?? false);

    return {
      rows,
      basketUnread,
      totalScaled,
      availableScaled,
      supply,
      surplusScaled,
      composition,
      drift,
      readAt: outdated || live.isError ? undefined : dataUpdatedAt,
      isLoading: !readFailed && (outdated || assets == null),
    };
  }, [data, assets, liveAssets, live.isError, dataUpdatedAt, outdated]);
}
