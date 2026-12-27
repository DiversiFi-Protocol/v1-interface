import { useMemo, useRef } from 'react';

import { type Address, erc20Abi } from 'viem';
import { useReadContract, useReadContracts } from 'wagmi';

import { reserveManagerAbi } from '@/abi/reserveManager';
import { RESERVE_MANAGER_ADDRESS, RESERVE_MANAGER_IS_V2 } from '@/constants/contracts';
import { LIVE_FIGURE_MAX_AGE_MS, POLL_INTERVAL_MS } from '@/constants/polling';
import type { SupportedAsset } from '@/constants/tokens';

import { hasReadFailed } from '@/hooks/steadyRead';

import { truncateAddress } from '@/lib/addressUtils';

/** The 0.88 fixed-point scale `targetAllocationQ88` is stored in. */
const Q88 = 2 ** 88;

export type ReserveAsset = SupportedAsset & {
  /** The asset's target share of the basket in 0.88 fixed point. Zero for an asset being retired. */
  targetAllocationQ88: bigint;
  /** The same target as a plain fraction, 0 to 1. */
  targetAllocation: number;
};

/**
 * The v2 reserve basket, read from the reserve manager rather than fixed when the app was built. Ported from
 * v2-interface's `useReserveAssets`.
 *
 * `getCurrentAssetParams()` is every asset with a nonzero current or target allocation: the list `burn` pays out
 * across, and a superset of the target list `mint` pulls from. It is read while the app runs because a list fixed at
 * start-up would miss an asset the basket gains: the mint quote would name the new coin by its address, and the mint
 * would be refused for a wallet holding plenty of it, because no balance of it would be read.
 *
 * Decimals come from the manager's own params, which it checks against the token when the asset is set. Symbols are
 * read from each token once and remembered by address, so a basket change keeps the names already read; a token
 * whose symbol does not read is named by its address. Undefined until read, and never read off v2.
 *
 * Plain version: the list of coins behind DFiUSD can change, so the app asks the contract for it every few seconds.
 */
export function useReserveAssets(): {
  reserveAssets: ReserveAsset[] | undefined;
  isError: boolean;
  /** Whether the basket, and the targets it carries, are unread or too old to call live. */
  isStale: boolean;
} {
  const basket = useReadContract({
    address: RESERVE_MANAGER_ADDRESS,
    abi: reserveManagerAbi,
    functionName: 'getCurrentAssetParams',
    query: {
      enabled: RESERVE_MANAGER_IS_V2,
      refetchInterval: POLL_INTERVAL_MS.brisk,
      refetchIntervalInBackground: true,
      staleTime: LIVE_FIGURE_MAX_AGE_MS,
    },
  });
  const params = basket.data;

  const symbols = useReadContracts({
    contracts: (params ?? []).map(
      ({ assetAddress }) =>
        ({ address: assetAddress, abi: erc20Abi, functionName: 'symbol' }) as const
    ),
    query: { enabled: params != null && params.length > 0, staleTime: Infinity },
  });

  /** Every symbol read so far, by lowercased token address. Never by position in the basket. */
  const knownSymbols = useRef(new Map<string, string>());

  const reserveAssets = useMemo(() => {
    if (params == null) return undefined;
    params.forEach(({ assetAddress }, index) => {
      const symbolRead = symbols.data?.[index];
      if (symbolRead?.status === 'success' && typeof symbolRead.result === 'string') {
        knownSymbols.current.set(assetAddress.toLowerCase(), symbolRead.result);
      }
    });
    // Waits for the symbols, unless their read failed outright, so the basket never shows addresses that turn into
    // names a moment later.
    const symbolsPending = symbols.data == null && !symbols.isError;
    const unnamedAsset = params.some(
      ({ assetAddress }) => !knownSymbols.current.has(assetAddress.toLowerCase())
    );
    if (symbolsPending && unnamedAsset) return undefined;

    return params.map(({ assetAddress, targetAllocationQ88, decimals }) => ({
      address: assetAddress as Address,
      symbol: knownSymbols.current.get(assetAddress.toLowerCase()) ?? truncateAddress(assetAddress),
      decimals,
      targetAllocationQ88,
      targetAllocation: Number(targetAllocationQ88) / Q88,
    }));
  }, [params, symbols.data, symbols.isError]);

  return { reserveAssets, isError: hasReadFailed(basket), isStale: basket.isStale };
}
