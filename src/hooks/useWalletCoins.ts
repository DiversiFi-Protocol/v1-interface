import { useQuery } from '@tanstack/react-query';
import { useAccount, usePublicClient } from 'wagmi';

import { chain } from '@/constants/chain';
import { WALLET_COINS } from '@/constants/walletCoins';

import { readWalletCoins, type WalletCoinBalance } from '@/lib/walletCoins';

const REFRESH_MS = 30_000;

const NO_COINS: WalletCoinBalance[] = [];

/**
 * The connected wallet's balance and worth of each coin in `WALLET_COINS`, read again every 30 seconds. `balances` is
 * undefined until it reads, and `isError` says no read has answered and at least one failed. It stays so while the next
 * try runs, where React Query's own `isError` turns off. A failed refresh keeps the last answer. On a network with no
 * listed coins there is nothing to read and the answer is an empty list.
 */
export function useWalletCoins(): { balances: WalletCoinBalance[] | undefined; isError: boolean } {
  const { address } = useAccount();
  const client = usePublicClient({ chainId: chain.id });
  const query = useQuery({
    queryKey: ['wallet-coins', chain.id, address],
    queryFn: () => {
      if (client == null || address == null) throw new Error('No wallet to read.');
      return readWalletCoins(client, WALLET_COINS, address);
    },
    enabled: client != null && address != null && WALLET_COINS.length > 0,
    refetchInterval: REFRESH_MS,
    staleTime: REFRESH_MS,
  });
  return WALLET_COINS.length === 0
    ? { balances: NO_COINS, isError: false }
    : { balances: query.data, isError: query.data == null && query.errorUpdateCount > 0 };
}
