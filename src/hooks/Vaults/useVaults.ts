import {
  keepPreviousData,
  type QueryClient,
  queryOptions,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { type Address, isAddressEqual, type PublicClient } from 'viem';
import { useAccount, usePublicClient } from 'wagmi';

import { chain } from '@/constants/chain';
import type { VaultEntry } from '@/constants/vaults';

import { hasReadFailed, steadyRead, useSteadyRead } from '@/hooks/steadyRead';

import { VAULT_ADAPTERS } from '@/lib/vaults/adapters';
import { findCreationBlock, measureYearlyRate } from '@/lib/vaults/history';
import { readVaultOverview, type VaultOverview } from '@/lib/vaults/overview';
import { projectedRateOf } from '@/lib/vaults/projectedRate';
import { readQueueTiming } from '@/lib/vaults/queueTiming';
import {
  type AsyncVaultRequests,
  type QueuedWithdrawals,
  readAsyncVaultRequests,
  readQueuedWithdrawals,
} from '@/lib/vaults/requests';
import { VAULT_QUERY_SCOPE } from '@/lib/vaults/steps';
import { findOwnLens, readUsdPrimeState, type UsdPrimeState } from '@/lib/vaults/usdPrime';
import {
  readInvestments,
  readLensBorrowers,
  readVenueReads,
} from '@/lib/vaults/usdPrimeInvestments';

/**
 * The chain reads of the Vaults section, ported from v2-interface's `hooks/MiscVaults/useMiscVaults.ts`. The vault's
 * figures and requests sit under `VAULT_QUERY_SCOPE`, so a confirmed transaction refreshes them all; which vault a
 * lens reads (`findOwnLens`) never changes and is kept outside it once read.
 */

/** How often a vault's figures and the wallet's requests are read again. */
export const VAULT_POLL_MS = 10_000;
/** How often a vault's rate is measured again. */
const RATE_REFRESH_MS = 5 * 60_000;

/** The listed vault at `address`, or undefined when the list does not name it. */
export const findListedVault = (vaults: VaultEntry[], address: string | undefined) =>
  address == null
    ? undefined
    : vaults.find((vault) => {
        try {
          return isAddressEqual(vault.address, address as Address);
        } catch {
          return false;
        }
      });

export type VaultRequests =
  | { kind: 'erc7540'; requests: AsyncVaultRequests }
  | { kind: 'queued-withdrawal'; withdrawals: QueuedWithdrawals }
  | { kind: 'usd-prime'; usdPrime: UsdPrimeState };

export type VaultSnapshot = VaultOverview & {
  blockNumber: bigint;
  requests?: VaultRequests;
};

/**
 * One vault's figures and the connected wallet's position and requests, read at one block. While a wallet's first
 * read is in flight or has failed, the same vault's last figures stand in, with the position and requests left out when
 * they were read for another wallet, so a wallet that connects does not empty the page or the forms under it.
 */
export function useVaultSnapshot(entry: VaultEntry | undefined) {
  const { address: account } = useAccount();
  const client = usePublicClient({ chainId: chain.id });
  const queryClient = useQueryClient();
  const creation = useVaultCreationBlock(
    entry != null && scansLogsForRequests(entry) ? entry.address : undefined
  );
  const options = vaultSnapshotQueryOptions(
    queryClient,
    client,
    entry,
    account,
    creation.data?.block
  );
  const snapshot = useSteadyRead(useQuery(options), options.queryKey);
  return {
    data: snapshot.data,
    isError: snapshot.isError || (account != null && hasReadFailed(creation)),
    error: snapshot.error,
  };
}

/** The kinds whose requests are found in the vault's logs, from the block it was created in. */
const scansLogsForRequests = (entry: VaultEntry) =>
  entry.kind === 'erc7540' || entry.kind === 'queued-withdrawal';

/**
 * `useVaultSnapshot` for every vault in `entries` at once, for a figure that sums the connected wallet's positions
 * (the Account total). Each vault's read is the same query its own page and card use, so a vault open elsewhere is
 * read once. Without a wallet nothing is read and every vault is unread: the account block that sums them is on every
 * page, and has no position to sum then.
 */
export function useListedVaultSnapshots(entries: readonly VaultEntry[]) {
  const { address: account } = useAccount();
  const client = usePublicClient({ chainId: chain.id });
  const queryClient = useQueryClient();
  const read = account == null ? [] : entries;
  const creations = useQueries({
    queries: read.map((entry) => ({
      ...creationBlockQueryOptions(client, scansLogsForRequests(entry) ? entry.address : undefined),
      enabled: client != null && scansLogsForRequests(entry),
      refetchInterval: creationBlockRefetchInterval,
    })),
  });
  const snapshots = useQueries({
    queries: read.map((entry, index) =>
      vaultSnapshotQueryOptions(queryClient, client, entry, account, creations[index].data?.block)
    ),
  });
  return entries.map((entry, index) => ({
    entry,
    vault: account == null ? undefined : snapshots[index].data,
  }));
}

export function vaultSnapshotQueryOptions(
  queryClient: QueryClient,
  client: PublicClient | undefined,
  entry: VaultEntry | undefined,
  account: Address | undefined,
  creationBlock: bigint | undefined
) {
  const scansLogs =
    account != null && (entry?.kind === 'erc7540' || entry?.kind === 'queued-withdrawal');
  return queryOptions<VaultSnapshot>({
    placeholderData: (previous, previousQuery) => {
      if (previous == null || previousQuery == null) return undefined;
      const [, , previousChainId, previousVault, previousKind, previousAccount] =
        previousQuery.queryKey;
      if (
        previousChainId !== chain.id ||
        previousVault !== entry?.address ||
        previousKind !== entry?.kind
      ) {
        return undefined;
      }
      // Figures read with no wallet hold nothing of any wallet's, so they stand in whole: USD Prime's request forms
      // are drawn from `requests`, and leaving it out takes them off the page with what was typed in them.
      const isAnotherWallets = previousAccount != null && previousAccount !== account;
      return isAnotherWallets ? { ...previous, wallet: undefined, requests: undefined } : previous;
    },
    queryKey: [VAULT_QUERY_SCOPE, 'overview', chain.id, entry?.address, entry?.kind, account],
    queryFn: async ({ signal }): Promise<VaultSnapshot> => {
      if (client == null || entry == null) throw new Error('No vault to read.');
      const block = await client.getBlock();
      if (block.number == null || block.hash == null) {
        throw new Error('The latest block came back without a number or a hash.');
      }
      const head = { number: block.number, hash: block.hash, timestamp: block.timestamp };
      // The lens only adds figures (share value, queue positions), so a failed read of it never fails the snapshot.
      const lens = await findOwnLens(queryClient, client, entry).catch(() => undefined);
      const readRequests = async (): Promise<VaultRequests | undefined> => {
        // USD Prime's fees, switch and screeners show before a wallet connects too.
        if (entry.kind === 'usd-prime') {
          return {
            kind: 'usd-prime',
            usdPrime: await readUsdPrimeState({
              client,
              entry,
              lens,
              account,
              blockNumber: head.number,
              chainTime: head.timestamp,
            }),
          };
        }
        if (account == null || entry.kind === 'erc4626') return undefined;
        if (creationBlock == null) throw new Error('The vault creation block is not available.');
        const args = { client, vault: entry.address, account, creationBlock, head, signal };
        return entry.kind === 'erc7540'
          ? { kind: 'erc7540', requests: await readAsyncVaultRequests(args) }
          : { kind: 'queued-withdrawal', withdrawals: await readQueuedWithdrawals(args) };
      };
      const [overview, requests] = await Promise.all([
        readVaultOverview({ client, entry, lens, account, blockNumber: head.number }),
        readRequests(),
      ]);
      signal.throwIfAborted();
      return { ...overview, blockNumber: head.number, requests };
    },
    enabled: client != null && entry != null && (!scansLogs || creationBlock != null),
    refetchInterval: VAULT_POLL_MS,
    staleTime: VAULT_POLL_MS,
    refetchIntervalInBackground: false,
  });
}

/**
 * The lens's `investments()` at one block, read once for the pie and the projected rate, since each call walks every
 * borrower.
 */
const fetchInvestments = (
  queryClient: QueryClient,
  client: PublicClient,
  lens: Address,
  blockNumber: bigint
) =>
  queryClient.fetchQuery({
    queryKey: [VAULT_QUERY_SCOPE, 'investments', chain.id, lens, blockNumber.toString()],
    queryFn: () => readInvestments(client, lens, blockNumber),
    staleTime: Infinity,
  });

/**
 * The USD Prime investments pie and borrowers from the vault's lens, read at the block the page shows. The last block's
 * answer stands in while the next is read. Null from when the lens fails to answer, at any block, until it does, and
 * when it belongs to another vault; undefined before the first answer.
 */
export function useLensInvestments(entry: VaultEntry, blockNumber: bigint) {
  const client = usePublicClient({ chainId: chain.id });
  const queryClient = useQueryClient();
  const subject = [VAULT_QUERY_SCOPE, 'lensInvestments', chain.id, entry.address, entry.lens];
  const query = useQuery({
    queryKey: [...subject, blockNumber.toString()],
    queryFn: async () => {
      if (client == null || entry.lens == null) throw new Error('No lens to read.');
      const lens = await findOwnLens(queryClient, client, entry);
      if (lens == null) return null;
      const [investments, borrowers, block] = await Promise.all([
        fetchInvestments(queryClient, client, lens, blockNumber),
        readLensBorrowers(client, lens, blockNumber),
        client.getBlock({ blockNumber }),
      ]);
      const venueReads = await readVenueReads(client, entry.address, investments, blockNumber);
      return { investments, borrowers, venueReads, chainTime: block.timestamp };
    },
    enabled: client != null && entry.lens != null,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    refetchInterval: (query) => (query.state.status === 'error' ? VAULT_POLL_MS : false),
  });
  const investments = useSteadyRead(query, subject);
  return investments.isError ? null : investments.data;
}

/**
 * The projected rate of a vault the list names a lens for, read at the block the page shows, apart from the snapshot so
 * the forms and balances never wait for it. The last block's rate stands in, marked as updating, while the next is
 * read. Null from when the lens fails to answer, at any block, until it does, and when it belongs to another vault;
 * undefined before the first answer. A read that failed is tried again at the vault's pace, so it recovers on a chain
 * that mines nothing.
 */
export function useProjectedRate(entry: VaultEntry | undefined, blockNumber: bigint | undefined) {
  const client = usePublicClient({ chainId: chain.id });
  const queryClient = useQueryClient();
  const subject = [VAULT_QUERY_SCOPE, 'projectedRate', chain.id, entry?.address, entry?.lens];
  const query = useQuery({
    queryKey: [...subject, blockNumber?.toString()],
    queryFn: async () => {
      if (client == null || entry?.lens == null || blockNumber == null) {
        throw new Error('No lens to read.');
      }
      const lens = await findOwnLens(queryClient, client, entry);
      return lens == null
        ? null
        : projectedRateOf(await fetchInvestments(queryClient, client, lens, blockNumber));
    },
    enabled: client != null && entry?.lens != null && blockNumber != null,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    refetchInterval: (query) => (query.state.status === 'error' ? VAULT_POLL_MS : false),
  });
  const rate = useSteadyRead(query, subject);
  return rate.isError
    ? { rate: null, isUpdating: false }
    : { rate: rate.data, isUpdating: rate.isPlaceholderData };
}

/**
 * The block a vault's contract appeared in (or block 0, not exact, where the node no longer holds the state to say).
 * An exact answer never changes, so it is kept for as long as the page is open; an inexact one is looked up again at
 * the rate's pace.
 */
export function useVaultCreationBlock(vault: Address | undefined) {
  const client = usePublicClient({ chainId: chain.id });
  return useQuery({
    ...creationBlockQueryOptions(client, vault),
    enabled: client != null && vault != null,
    refetchInterval: creationBlockRefetchInterval,
  });
}

/** A failed lookup is tried again at the vault's pace, an inexact answer at the rate's, an exact one never. */
const creationBlockRefetchInterval = (query: {
  state: { status: string; data?: { exact: boolean } };
}) => {
  if (query.state.status === 'error') return VAULT_POLL_MS;
  return query.state.data?.exact === false ? RATE_REFRESH_MS : false;
};

/** The creation block's read, for a hook that needs it inside a read of its own. Works for any contract. */
export const creationBlockQueryOptions = (
  client: PublicClient | undefined,
  contract: Address | undefined
) =>
  queryOptions({
    queryKey: [VAULT_QUERY_SCOPE, 'creationBlock', chain.id, contract],
    queryFn: async () => {
      if (client == null || contract == null) throw new Error('No contract to look for.');
      return findCreationBlock(client, contract, await client.getBlockNumber({ cacheTime: 0 }));
    },
    staleTime: (query) => (query.state.data?.exact === false ? RATE_REFRESH_MS : Infinity),
    gcTime: Infinity,
  });

/**
 * A vault's yearly rate, measured from its share price, read again every few minutes. `entry` is undefined where no
 * measured rate is shown. It ends at the snapshot's block, not a newer one, so the events read for the page reach it
 * (`whyNotYearly`).
 */
export function useMeasuredRate(entry: VaultEntry | undefined, vault: VaultSnapshot | undefined) {
  const shareDecimals = vault?.shareDecimals;
  const client = usePublicClient({ chainId: chain.id });
  const creation = useVaultCreationBlock(entry?.address);
  const creationBlock = creation.data;
  const rate = useQuery({
    queryKey: [
      VAULT_QUERY_SCOPE,
      'rate',
      chain.id,
      entry?.address,
      entry?.kind,
      creationBlock?.block.toString(),
      creationBlock?.exact,
      shareDecimals,
    ],
    queryFn: async () => {
      if (client == null || entry == null || creationBlock == null || vault == null) {
        throw new Error('No vault to read.');
      }
      const head = await client.getBlock({ blockNumber: vault.blockNumber });
      return measureYearlyRate({
        client,
        vault: entry.address,
        abi: VAULT_ADAPTERS[entry.kind].abi,
        shareDecimals: vault.shareDecimals,
        creation: creationBlock,
        head: { number: head.number, timestamp: head.timestamp },
      });
    },
    enabled: client != null && entry != null && creationBlock != null && shareDecimals != null,
    staleTime: RATE_REFRESH_MS,
    refetchInterval: RATE_REFRESH_MS,
  });
  // A creation lookup that failed is the rate not measured, not a rate still on its way.
  return { data: rate.data, isError: hasReadFailed(rate) || hasReadFailed(creation) };
}

/**
 * When a withdrawal requested now at a queued-withdrawal vault can be paid, and where its asset is, read without a
 * wallet so it shows before anyone deposits. Nothing for a vault of another kind.
 */
export function useQueueTiming(entry: VaultEntry | undefined) {
  const client = usePublicClient({ chainId: chain.id });
  const query = useQuery({
    queryKey: [VAULT_QUERY_SCOPE, 'queueTiming', chain.id, entry?.address],
    queryFn: () => {
      if (client == null || entry == null) throw new Error('No vault to read.');
      return readQueueTiming(client, entry.address);
    },
    enabled: client != null && entry?.kind === 'queued-withdrawal',
    refetchInterval: VAULT_POLL_MS,
    staleTime: VAULT_POLL_MS,
    refetchIntervalInBackground: false,
  });
  return steadyRead(query);
}
