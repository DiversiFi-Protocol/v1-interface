import { useMemo } from 'react';

import { Address, erc20Abi, formatUnits } from 'viem';
import { useAccount, useReadContracts } from 'wagmi';

import { RESERVE_MANAGER_IS_V2 } from '@/constants/contracts';
import { ALL_SUPPORTED_TOKENS, BACKED_TOKEN, type SupportedAsset } from '@/constants/tokens';

import { useReserveAssets } from '@/hooks/ReserveManager/useReserveAssets';

const QUERY_CONFIG = {
  refetchInterval: 10_000,
  staleTime: 10_000,
};

function getAssetBalanceContracts(
  walletAddress: Address | undefined,
  tokens: readonly SupportedAsset[]
) {
  if (!walletAddress) return [];

  return tokens.map(
    (asset) =>
      ({
        address: asset.address,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [walletAddress],
      }) as const
  );
}

/**
 * The connected wallet's balance of DFiUSD and of each basket coin: the fixed list on the v1 BackingPool, the basket
 * the reserve manager names now on v2, so a coin added to the basket gets its balance read. A coin whose read failed
 * has '' for its balance, never '0': show it as a dash.
 */
export function useAssetBalances() {
  const { address } = useAccount();
  const { reserveAssets } = useReserveAssets();
  const tokens = useMemo(
    () => (RESERVE_MANAGER_IS_V2 ? [...(reserveAssets ?? []), BACKED_TOKEN] : ALL_SUPPORTED_TOKENS),
    [reserveAssets]
  );

  const balanceQuery = useReadContracts({
    contracts: getAssetBalanceContracts(address, tokens),
    query: {
      enabled: !!address,
      ...QUERY_CONFIG,
    },
  });

  const balances = useMemo(() => {
    const assetBalances = balanceQuery.data?.map(({ result, status }, idx) => {
      const { address, symbol, decimals } = tokens[idx];
      const asset = { address, symbol, decimals };

      if (status === 'success') {
        return {
          balance: formatUnits(result, asset.decimals),
          ...asset,
        };
      }
      return {
        balance: '',
        ...asset,
      };
    });

    return assetBalances;
  }, [balanceQuery.data, tokens]);

  return {
    balances,
    isFetching: balanceQuery.isFetching,
    isLoading: balanceQuery.isLoading,
    isError: balanceQuery.isError,
  };
}
