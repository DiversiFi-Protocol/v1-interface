import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Address } from 'viem';
import { usePublicClient } from 'wagmi';

import { usdPrimeVaultAbi } from '@/abi/usdPrimeVault';
import { chain } from '@/constants/chain';

import { readShareValueMoves } from '@/lib/vaults/shareValueMoves';
import { VAULT_QUERY_SCOPE } from '@/lib/vaults/steps';
import { readUsdPrimeOutlook } from '@/lib/vaults/usdPrimeOutlook';

import { creationBlockQueryOptions, VAULT_POLL_MS, type VaultSnapshot } from './useVaults';

/**
 * What could lower the USD Prime share value next, and what moved it before, each read at the block the page shows and
 * apart from the snapshot, so the forms and balances never wait for a scan of the vault's history. The last block's
 * answer stands in while the next is read, and a read that came back short is tried again at the vault's pace.
 */

export function useUsdPrimeOutlook(vault: VaultSnapshot) {
  const client = usePublicClient({ chainId: chain.id });
  const queryClient = useQueryClient();
  const outlook = useQuery({
    queryKey: [
      VAULT_QUERY_SCOPE,
      'usdPrimeOutlook',
      chain.id,
      vault.entry.address,
      vault.blockNumber.toString(),
    ],
    queryFn: ({ signal }) => {
      if (client == null) throw new Error('No chain to read.');
      return readUsdPrimeOutlook({
        client,
        vault: vault.entry.address,
        shareToken: vault.shareToken,
        shareDecimals: vault.shareDecimals,
        assetDecimals: vault.assetDecimals,
        blockNumber: vault.blockNumber,
        creationBlockOf: async (contract) =>
          (await queryClient.fetchQuery(creationBlockQueryOptions(client, contract))).block,
        signal,
      });
    },
    enabled: client != null,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    refetchInterval: ({ state: { data, status } }) =>
      status === 'error' ||
      (data != null && (data.loans == null || data.schedule?.complete !== true))
        ? VAULT_POLL_MS
        : false,
  });
  return outlook.isError ? null : outlook.data;
}

/** Null when the vault's history could not be read; undefined before the first answer, or while not `enabled`. */
export function useShareValueHistory(vault: VaultSnapshot | undefined, enabled = true) {
  const client = usePublicClient({ chainId: chain.id });
  const queryClient = useQueryClient();
  const history = useQuery({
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
    enabled: enabled && client != null && vault?.entry.kind === 'usd-prime',
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    refetchInterval: ({ state: { data, status } }) =>
      status === 'error' || data?.complete === false ? VAULT_POLL_MS : false,
  });
  return history.isError ? null : history.data;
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
