import { erc20Abi, zeroAddress } from 'viem';
import { useAccount, useReadContracts } from 'wagmi';

import { chain } from '@/constants/chain';
import { INDEX_TOKENS } from '@/constants/tokens';

const QUERY_CONFIG = {
  refetchInterval: 10_000,
  staleTime: 10_000,
};

/**
 * The connected wallet's balance of each of DiversiFi's index tokens, in the token's own units; undefined until it
 * reads, and where its read failed. Read apart from the basket's coins (`useAssetBalances`), so a basket that is
 * slow, fails or changes never holds these back.
 *
 * Plain version: how much DFiUSD the wallet has, asked for by itself.
 */
export function useIndexTokenBalances() {
  const { address } = useAccount();
  const { data } = useReadContracts({
    contracts: INDEX_TOKENS.map(
      (token) =>
        ({
          address: token.address,
          abi: erc20Abi,
          functionName: 'balanceOf',
          args: [address ?? zeroAddress],
          chainId: chain.id,
        }) as const
    ),
    query: { enabled: address != null, ...QUERY_CONFIG },
  });
  return INDEX_TOKENS.map((token, index) => ({ token, balance: data?.[index]?.result }));
}
