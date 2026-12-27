import { useQuery } from '@tanstack/react-query';
import { usePublicClient } from 'wagmi';

import { chain } from '@/constants/chain';
import type { VaultEntry } from '@/constants/vaults';

import { hasReadFailed } from '@/hooks/steadyRead';

import { VAULT_ADAPTERS } from '@/lib/vaults/adapters';
import { VAULT_QUERY_SCOPE } from '@/lib/vaults/steps';

/**
 * What an amount comes to at an `erc4626`, `erc7540` or `queued-withdrawal` vault, ported from v2-interface's
 * `hooks/MiscVaults/useVaultQuote.ts`:
 *
 * - an instant (`erc4626`) vault quotes exactly what its call pays: `previewDeposit`, `previewRedeem`, and
 *   `previewWithdraw` for the shares a withdrawal of an exact amount of the asset burns, fees included;
 * - a queued-withdrawal vault (stRAIL) prices a deposit and fixes a withdrawal request at exactly `convertToShares`
 *   and `convertToAssets`;
 * - a request-and-claim (`erc7540`) vault settles at the price of the settlement moment, which no view can know, and
 *   the standard has its previews revert, so the conversions at today's price are an estimate only (`isEstimate`).
 *
 * Plain version: how many shares a deposit gets, how much a withdrawal pays, or how many shares a withdrawal of an
 * exact amount burns, as exactly as the vault can say ahead of time.
 */
export type VaultQuoteDirection = 'deposit' | 'withdraw' | 'withdraw-assets';

const QUOTE_FUNCTION: Record<'preview' | 'conversion', Record<VaultQuoteDirection, string>> = {
  preview: {
    deposit: 'previewDeposit',
    withdraw: 'previewRedeem',
    'withdraw-assets': 'previewWithdraw',
  },
  conversion: {
    deposit: 'convertToShares',
    withdraw: 'convertToAssets',
    'withdraw-assets': 'convertToShares',
  },
};

/** How often a typed amount is quoted again. */
const QUOTE_POLL_MS = 5_000;

export function useVaultQuote(
  entry: VaultEntry,
  direction: VaultQuoteDirection,
  amount: bigint | undefined
) {
  const client = usePublicClient({ chainId: chain.id });
  const functionName =
    QUOTE_FUNCTION[entry.kind === 'erc4626' ? 'preview' : 'conversion'][direction];
  const query = useQuery({
    queryKey: [
      VAULT_QUERY_SCOPE,
      'quote',
      chain.id,
      entry.address,
      entry.kind,
      functionName,
      amount?.toString(),
    ],
    queryFn: () => {
      if (client == null || amount == null) throw new Error('Nothing to quote.');
      return client.readContract({
        address: entry.address,
        abi: VAULT_ADAPTERS[entry.kind].abi,
        functionName,
        args: [amount],
      }) as Promise<bigint>;
    },
    enabled: client != null && amount != null && amount > 0n,
    refetchInterval: QUOTE_POLL_MS,
    staleTime: QUOTE_POLL_MS,
  });
  return {
    quote: query.data,
    isEstimate: entry.kind === 'erc7540',
    isError: hasReadFailed(query),
  };
}
