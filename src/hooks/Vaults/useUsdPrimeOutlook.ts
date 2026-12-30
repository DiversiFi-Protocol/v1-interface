import {
  keepPreviousData,
  type QueryClient,
  queryOptions,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { Address, PublicClient } from 'viem';
import { useAccount, usePublicClient } from 'wagmi';

import { usdPrimeVaultAbi } from '@/abi/usdPrimeVault';
import { chain } from '@/constants/chain';

import { readShareValueMoves } from '@/lib/vaults/shareValueMoves';
import { VAULT_QUERY_SCOPE } from '@/lib/vaults/steps';
import type { UsdPrimeState } from '@/lib/vaults/usdPrime';
import { readUsdPrimeOutlook, type UsdPrimeOutlook } from '@/lib/vaults/usdPrimeOutlook';

import { useSteadyRead } from '../steadyRead';
import { creationBlockQueryOptions, VAULT_POLL_MS, type VaultSnapshot } from './useVaults';

/**
 * What could lower the USD Prime share value next, and what moved it before, each read at the block the page shows and
 * apart from the snapshot, so the forms and balances never wait for a scan of the vault's history. The last block's
 * answer stands in while the next is read, and a read that came back short is tried again at the vault's pace.
 */

/**
 * An outlook with the page's own figures and the wallet's of the same block: what a loss does to a saver is worked out
 * from all three, and figures of two blocks would give an amount that was never true.
 */
export type UsdPrimeOutlookRead = {
  vault: VaultSnapshot;
  state: UsdPrimeState;
  outlook: UsdPrimeOutlook;
  /**
   * What write-downs took off each loan up to that block, by borrower. Undefined until the vault's events have read that
   * far, which is asked only when a late loan is written down.
   */
  writtenOff: ReadonlyMap<bigint, bigint> | undefined;
};

/** The vault's history up to a snapshot's block. A read that failed or came back short is tried again. */
const shareValueHistoryQueryOptions = (
  client: PublicClient | undefined,
  queryClient: QueryClient,
  vault: VaultSnapshot | undefined
) =>
  queryOptions({
    queryKey: [
      VAULT_QUERY_SCOPE,
      'shareValueHistory',
      chain.id,
      vault?.entry.address,
      vault?.blockNumber.toString(),
    ],
    queryFn: async ({ signal }) => {
      if (client == null || vault == null) throw new Error('No vault to read.');
      const { address } = vault.entry;
      const [creation, block] = await Promise.all([
        queryClient.fetchQuery(creationBlockQueryOptions(client, address)),
        client.getBlock({ blockNumber: vault.blockNumber }),
      ]);
      if (block.hash == null) throw new Error('The block came back without a hash.');
      const read = await readShareValueMoves({
        client,
        vault: address,
        assetDecimals: vault.assetDecimals,
        creationBlock: creation.block,
        head: { number: vault.blockNumber, hash: block.hash },
        signal,
      });
      signal.throwIfAborted();
      return read;
    },
    staleTime: ({ state: { data } }) => (data?.complete === false ? 0 : Infinity),
    refetchInterval: ({ state: { data, status } }) =>
      status === 'error' || data?.complete === false ? VAULT_POLL_MS : false,
  });

/**
 * Null when no block's outlook could be read; undefined before the first answer. `isUpdating` while it is an older
 * block's, and `hasFailed` once a newer one could not be read, until one is: a loss the page knows of still stands then,
 * and there may be more. `hasVaultFailed` is whether the page's own read of the vault has failed and not answered since.
 */
export function useUsdPrimeOutlook(
  vault: VaultSnapshot | undefined,
  hasVaultFailed: boolean
): (UsdPrimeOutlookRead & { isUpdating: boolean; hasFailed: boolean }) | null | undefined {
  const client = usePublicClient({ chainId: chain.id });
  const queryClient = useQueryClient();
  const { address: account } = useAccount();
  const usdPrime = vault?.requests?.kind === 'usd-prime' ? vault.requests.usdPrime : undefined;
  // Figures read with no wallet stand in for an account that has just connected (`vaultSnapshotQueryOptions`). An outlook
  // made of them would stay this account's for the whole block, without the account's own amounts.
  const state = usdPrime?.wallet?.account === account ? usdPrime : undefined;
  const subject = [VAULT_QUERY_SCOPE, 'usdPrimeOutlook', chain.id, vault?.entry.address, account];
  const { data, error, errorUpdateCount, isError, isPlaceholderData } = useQuery({
    queryKey: [...subject, vault?.blockNumber.toString()],
    queryFn: async ({ signal }): Promise<Omit<UsdPrimeOutlookRead, 'writtenOff'>> => {
      if (client == null || vault == null || state == null) throw new Error('No vault to read.');
      const outlook = await readUsdPrimeOutlook({
        client,
        vault: vault.entry.address,
        shareToken: vault.shareToken,
        pricing: {
          totalAssets: vault.totalAssets,
          performanceFeeWad: state.fees.performanceFeeWad,
          shareDecimals: vault.shareDecimals,
          assetDecimals: vault.assetDecimals,
        },
        blockNumber: vault.blockNumber,
        creationBlockOf: async (contract) =>
          (await queryClient.fetchQuery(creationBlockQueryOptions(client, contract))).block,
        signal,
      });
      return { vault, state, outlook };
    },
    enabled: client != null && state != null,
    // Another wallet's amounts never stand in for this one's.
    placeholderData: (previous) =>
      previous?.state.wallet?.account === account ? previous : undefined,
    staleTime: Infinity,
    refetchInterval: ({ state: { data, status } }) =>
      status === 'error' ||
      (data != null && (data.outlook.loans == null || data.outlook.schedule?.complete !== true))
        ? VAULT_POLL_MS
        : false,
  });
  // An account not read yet has no `state`, so this read cannot start until its figures are read. Once those have failed
  // so has this, and it says so until it answers itself.
  const cannotStart = hasVaultFailed && vault?.entry.kind === 'usd-prime' && state == null;
  const read = useSteadyRead(
    { data, error, errorUpdateCount, isError: isError || cannotStart, isPlaceholderData },
    subject
  );
  // A query of its own, so a warning never waits for a scan of the vault's whole history.
  const needsWrittenOff =
    client != null &&
    read.data?.outlook.loans?.borrowers.some(({ late }) => late?.writtenDown) === true;
  const history = useQuery({
    ...shareValueHistoryQueryOptions(client, queryClient, read.data?.vault),
    enabled: needsWrittenOff,
  });
  // The page's own block too, so its history is usually there once its outlook lands.
  useQuery({
    ...shareValueHistoryQueryOptions(client, queryClient, vault),
    enabled: needsWrittenOff && vault != null,
  });
  if (read.data == null) return read.isError ? null : undefined;
  const { readThrough, writtenOff } = history.data ?? {};
  return {
    ...read.data,
    writtenOff:
      readThrough != null && readThrough >= read.data.vault.blockNumber ? writtenOff : undefined,
    isUpdating: read.isPlaceholderData,
    hasFailed: read.isError,
  };
}

/**
 * Null when no block's history could be read; undefined before the first answer, or while not `enabled`. Once a newer
 * block's could not be read, the last one read stands, not `complete`, until one is.
 */
export function useShareValueHistory(vault: VaultSnapshot | undefined, enabled = true) {
  const client = usePublicClient({ chainId: chain.id });
  const queryClient = useQueryClient();
  const query = useQuery({
    ...shareValueHistoryQueryOptions(client, queryClient, vault),
    enabled: enabled && client != null && vault?.entry.kind === 'usd-prime',
    placeholderData: keepPreviousData,
  });
  const history = useSteadyRead(query, ['shareValueHistory', vault?.entry.address]);
  if (history.data == null) return history.isError ? null : undefined;
  return history.isError ? { ...history.data, complete: false } : history.data;
}

export type ShareValueStep = {
  timestamp: bigint;
  /** One share's value just before the block and at its end; undefined where the node no longer holds that state. */
  before: bigint | undefined;
  after: bigint | undefined;
};

/** When each block was mined, and one share's value before and after it, by block number. */
export function useShareValueSteps(
  vaultAddress: Address,
  shareDecimals: number,
  blockNumbers: readonly bigint[]
) {
  const client = usePublicClient({ chainId: chain.id });
  return useQuery({
    queryKey: [
      VAULT_QUERY_SCOPE,
      'shareValueSteps',
      chain.id,
      vaultAddress,
      blockNumbers.map(String),
    ],
    queryFn: async () => {
      if (client == null) throw new Error('No chain to read.');
      const valueAt = (blockNumber: bigint) =>
        client
          .readContract({
            address: vaultAddress,
            abi: usdPrimeVaultAbi,
            functionName: 'convertToAssets',
            args: [10n ** BigInt(shareDecimals)],
            blockNumber,
          })
          .catch(() => undefined);
      return new Map(
        await Promise.all(
          blockNumbers.map(async (blockNumber): Promise<[bigint, ShareValueStep]> => {
            const [block, before, after] = await Promise.all([
              client.getBlock({ blockNumber }),
              valueAt(blockNumber - 1n),
              valueAt(blockNumber),
            ]);
            return [blockNumber, { timestamp: block.timestamp, before, after }];
          })
        )
      );
    },
    enabled: client != null && blockNumbers.length > 0,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    refetchInterval: ({ state: { status } }) => (status === 'error' ? VAULT_POLL_MS : false),
  });
}
