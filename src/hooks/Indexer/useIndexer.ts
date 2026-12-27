import { useQuery } from '@tanstack/react-query';
import type { Address } from 'viem';
import { usePublicClient } from 'wagmi';

import { chain } from '@/constants/chain';

import { steadyRead } from '@/hooks/steadyRead';

import {
  HAS_INDEXER,
  readBorrowerTotals,
  readSharePrice,
  readWalletPoints,
} from '@/lib/indexer/indexer';
import { type BorrowerHistory, readLensBorrowers } from '@/lib/vaults/usdPrimeInvestments';

const INDEXER_QUERY_SCOPE = 'indexer';
/** A share price is sampled once an hour; a total moves with any block, but no figure here needs it sooner. */
const INDEXER_REFRESH_MS = 30_000;

const useIndexerRead = <Answer>(
  name: string,
  vault: Address,
  read: (vault: Address, signal?: AbortSignal) => Promise<Answer>
) => {
  const query = useQuery({
    queryKey: [INDEXER_QUERY_SCOPE, name, chain.id, vault],
    queryFn: ({ signal }) => read(vault, signal),
    enabled: HAS_INDEXER,
    refetchInterval: INDEXER_REFRESH_MS,
    staleTime: INDEXER_REFRESH_MS,
    refetchIntervalInBackground: false,
  });
  return steadyRead(query);
};

export const useSharePrice = (vault: Address) =>
  useIndexerRead('sharePrice', vault, readSharePrice);

/**
 * Each borrower's lifetime totals by id, with what the lens says the pool counted on it at the block they run through.
 * Null where the indexer does not know the vault.
 */
export const useBorrowerHistory = (vault: Address, lens: Address) => {
  const client = usePublicClient({ chainId: chain.id });
  return useIndexerRead(`borrowerHistory:${lens}`, vault, async (_vault, signal) => {
    const totals = await readBorrowerTotals(vault, signal);
    if (totals === null) return null;
    if (client == null) throw new Error('No chain to read.');
    // A node that no longer holds that block leaves only what is counted unknown.
    const counted = await readLensBorrowers(client, lens, totals.indexedThrough.blockNumber).catch(
      () => undefined
    );
    return new Map(
      totals.borrowers.map((borrower): [bigint, BorrowerHistory] => [
        borrower.borrowerId,
        {
          ...borrower,
          counted: counted?.find(({ borrowerId }) => borrowerId === borrower.borrowerId)?.position
            .counted,
        },
      ])
    );
  });
};

/**
 * The wallet's points from the indexer's points ledger, which moves once an hour. Null where the indexer does not serve
 * this chain; not read without an indexer or a wallet.
 */
export const useWalletPoints = (wallet: Address | undefined) => {
  const query = useQuery({
    queryKey: [INDEXER_QUERY_SCOPE, 'walletPoints', chain.id, wallet],
    queryFn: ({ signal }) => {
      if (wallet == null) throw new Error('No wallet to read points for.');
      return readWalletPoints(wallet, signal);
    },
    enabled: HAS_INDEXER && wallet != null,
    refetchInterval: INDEXER_REFRESH_MS,
    staleTime: INDEXER_REFRESH_MS,
    refetchIntervalInBackground: false,
  });
  return steadyRead(query);
};
