import { useQuery } from '@tanstack/react-query';
import type { Address } from 'viem';
import { usePublicClient } from 'wagmi';

import { chain } from '@/constants/chain';

import { HAS_INDEXER, readBorrowerTotals, readSharePrice } from '@/lib/indexer/indexer';
import { type BorrowerHistory, readLensBorrowers } from '@/lib/vaults/usdPrimeInvestments';

const INDEXER_QUERY_SCOPE = 'indexer';
/** A share price is sampled once an hour; a total moves with any block, but no figure here needs it sooner. */
const INDEXER_REFRESH_MS = 30_000;

const useIndexerRead = <Answer>(
  name: string,
  vault: Address,
  read: (vault: Address, signal?: AbortSignal) => Promise<Answer>
) =>
  useQuery({
    queryKey: [INDEXER_QUERY_SCOPE, name, chain.id, vault],
    queryFn: ({ signal }) => read(vault, signal),
    enabled: HAS_INDEXER,
    refetchInterval: INDEXER_REFRESH_MS,
    staleTime: INDEXER_REFRESH_MS,
    refetchIntervalInBackground: false,
  });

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
