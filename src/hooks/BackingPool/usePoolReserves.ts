import { useMemo } from 'react';

import { formatUnits } from 'viem';
import { useReadContract, useReadContracts } from 'wagmi';

import IBackingPool from '@/abi/IBackingPool';
import { RESERVE_MANAGER_ADDRESS } from '@/constants/contracts';
import {
  NORMALIZED_ASSET_DECIMALS,
  SUPPORTED_RESERVE_ASSETS,
  type SupportedAsset,
} from '@/constants/tokens';

const QUERY_CONFIG = {
  refetchInterval: 10_000,
  staleTime: 10_000,
  refetchIntervalInBackground: true,
  refetchOnWindowFocus: true,
};

export function useGetTotalScaledReserves() {
  const { data, isLoading, isError, isFetching } = useReadContract({
    address: RESERVE_MANAGER_ADDRESS,
    abi: IBackingPool,
    functionName: 'getTotalReservesScaled',
    query: QUERY_CONFIG,
  });

  return {
    totalScaledReserves: data ? formatUnits(data, NORMALIZED_ASSET_DECIMALS) : '',
    isLoading,
    isError,
    isFetching,
  };
}

function getSpecificScaledReservesContracts(assets: readonly SupportedAsset[]) {
  return assets.map(
    (a) =>
      ({
        address: RESERVE_MANAGER_ADDRESS,
        abi: IBackingPool,
        functionName: 'getSpecificReservesScaled',
        args: [a.address],
      }) as const
  );
}

/**
 * What the reserve holds of each asset, at 18 decimals. Both the v1 BackingPool and the v2 reserve manager answer
 * `getSpecificReservesScaled`; `assets` is the basket, the fixed list by default and the live list on v2.
 */
export function useAllAssetScaledReserves(
  assets: readonly SupportedAsset[] = SUPPORTED_RESERVE_ASSETS
) {
  const scaledReservesQuery = useReadContracts({
    contracts: getSpecificScaledReservesContracts(assets),
    query: QUERY_CONFIG,
  });

  const scaledReserves = useMemo(() => {
    return scaledReservesQuery.data?.map(({ result, status }, idx) => {
      const asset = assets[idx];

      if (status === 'success') {
        return {
          amount: formatUnits(result, NORMALIZED_ASSET_DECIMALS),
          ...asset,
        };
      }

      return {
        amount: '',
        ...asset,
      };
    });
  }, [scaledReservesQuery.data, assets]);

  return {
    scaledReserves,
    isLoading: scaledReservesQuery.isLoading,
    isFetching: scaledReservesQuery.isFetching,
    isError: scaledReservesQuery.isError,
  };
}
