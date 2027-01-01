import { useQuery } from '@tanstack/react-query';
import { type PublicClient, getAbiItem } from 'viem';
import { usePublicClient, useReadContracts } from 'wagmi';

import { reserveManagerAbi } from '@/abi/reserveManager';
import { savingsVaultAbi } from '@/abi/savingsVault';
import { chain } from '@/constants/chain';
import { RESERVE_MANAGER_ADDRESS, RESERVE_MANAGER_IS_V2 } from '@/constants/contracts';
import { FUNDS, type Fund } from '@/constants/funds';
import { POLL_INTERVAL_MS } from '@/constants/polling';

import { hasReadFailed } from '@/hooks/steadyRead';

import {
  ACTIVITY_WINDOWS,
  type ActivityBucket,
  type ActivityCache,
  type ActivityContracts,
  type ActivityReader,
  type ActivityTotals,
  type ActivityWindowKey,
  type ActivityWindowRead,
  type DecodedActivityLog,
  emptyActivityCache,
  readActivityWindow,
  summarizeActivity,
} from '@/lib/protocolActivity';

/**
 * Whether this chain has the contracts the panel reads: the in-kind reserve manager and at least one
 * savings vault, from the deployment artifact. The v1 pool on mainnet and Sepolia emits differently
 * shaped events, so there the page leaves the panel out.
 */
export const PROTOCOL_ACTIVITY_AVAILABLE = RESERVE_MANAGER_IS_V2 && FUNDS.length > 0;

/** Every savings vault whose exits and management fees the panel counts. */
const SAVINGS_VAULTS = FUNDS.map((fund) => fund.savingsVault);

/** The counted events, decoded by the ABIs the contracts were synced from. */
const ACTIVITY_EVENT_ABI = [
  getAbiItem({ abi: reserveManagerAbi, name: 'Mint' }),
  getAbiItem({ abi: reserveManagerAbi, name: 'Burn' }),
  getAbiItem({ abi: reserveManagerAbi, name: 'Swap' }),
  getAbiItem({ abi: savingsVaultAbi, name: 'RedeemInKind' }),
  getAbiItem({ abi: savingsVaultAbi, name: 'ManagementFeeAccrued' }),
];

/**
 * What this page session has read of each chain's activity, in memory only: nothing is written to
 * storage or sent anywhere, and a reload starts over from the wallet's RPC.
 */
const activityCaches = new Map<string, ActivityCache>();

const cacheFor = (key: string) => {
  let cache = activityCaches.get(key);
  if (cache == null) {
    cache = emptyActivityCache();
    activityCaches.set(key, cache);
  }
  return cache;
};

/** The two reads of a viem public client the activity reader needs. */
type ActivityClient = Pick<PublicClient, 'getBlock' | 'getLogs'>;

/**
 * The node-facing half of the panel: the latest block, a block by number, and the counted events
 * of the two contracts in a block range, decoded by their synced ABIs.
 */
const rpcActivityReader = (
  client: ActivityClient,
  contracts: ActivityContracts
): ActivityReader => ({
  latestBlock: async () => {
    const block = await client.getBlock({ blockTag: 'latest' });
    return { number: block.number, timestamp: Number(block.timestamp), hash: block.hash };
  },
  blockAt: async (blockNumber) => {
    const block = await client.getBlock({ blockNumber });
    return { number: block.number, timestamp: Number(block.timestamp), hash: block.hash };
  },
  logsBetween: async (fromBlock, toBlock) =>
    (await client.getLogs({
      address: [contracts.reserveManager, ...contracts.savingsVaults],
      events: ACTIVITY_EVENT_ABI,
      fromBlock,
      toBlock,
      strict: true,
    })) as unknown as DecodedActivityLog[],
});

export type ProtocolActivitySummary = Omit<ActivityWindowRead, 'activity'> & {
  totals: ActivityTotals;
  buckets: ActivityBucket[];
};

/** One fund's share token, for its exit and management fee figures, which are counted in shares. */
export type ActivityFund = { fund: Fund; shareDecimals?: number; shareSymbol?: string };

/**
 * The protocol's fees and volume over one of the panel's windows, read straight from the chain:
 * the window found by block time, the reserve manager's and the vault's events read across it,
 * and the sums taken here. See `lib/protocolActivity.ts` for what is counted and why.
 *
 * Everything comes from the wallet's RPC: block reads and chunked `getLogs`, with no indexer and
 * no backend. On mainnet a first open of the week costs one latest-block read, a handful of
 * block reads to find where the window opens, eleven `getLogs` calls of 5,000 blocks, and one block
 * read per block holding a counted event when the node does not stamp its logs with the block
 * time; the day costs two `getLogs` calls. Each refresh after that reads the newest block, the
 * last block read again to check the history still holds, and only the blocks since. The panel
 * mounts this only while it is on screen, on the slowest polling tier.
 */
export function useProtocolActivity(windowKey: ActivityWindowKey) {
  const client = usePublicClient({ chainId: chain.id });
  const enabled = PROTOCOL_ACTIVITY_AVAILABLE && client != null;

  /*
   * Each fund's share decimals and symbol, for the exit and management fee figures, which are
   * counted in that fund's shares. Read off each vault, which is its own share token.
   */
  const shareQuery = useReadContracts({
    contracts: FUNDS.flatMap(
      (fund) =>
        [
          { address: fund.savingsVault, abi: savingsVaultAbi, functionName: 'decimals' },
          { address: fund.savingsVault, abi: savingsVaultAbi, functionName: 'symbol' },
        ] as const
    ),
    query: { enabled, staleTime: Infinity },
  });

  const vaultsKey = SAVINGS_VAULTS.join(',');
  const query = useQuery({
    queryKey: ['protocolActivity', chain.id, RESERVE_MANAGER_ADDRESS, vaultsKey, windowKey],
    enabled,
    refetchInterval: POLL_INTERVAL_MS.background,
    staleTime: POLL_INTERVAL_MS.background,
    queryFn: async (): Promise<ProtocolActivitySummary> => {
      if (client == null) throw new Error('No chain to read');

      const contracts = { reserveManager: RESERVE_MANAGER_ADDRESS, savingsVaults: SAVINGS_VAULTS };
      const reader = rpcActivityReader(client, contracts);

      const { seconds, bucketSeconds } = ACTIVITY_WINDOWS[windowKey];
      const { activity, ...read } = await readActivityWindow({
        reader,
        windowSeconds: seconds,
        contracts,
        cache: cacheFor(`${chain.id}:${RESERVE_MANAGER_ADDRESS}:${vaultsKey}`),
      });
      return {
        ...read,
        ...summarizeActivity(activity, {
          // A chain younger than the window has no bars before its first block.
          windowStart: Math.max(read.windowStart, read.chainStart ?? read.windowStart),
          windowEnd: read.windowEnd,
          bucketSeconds,
          // The viewer's offset from UTC at the window's end, so the bars are their calendar days
          // and hours. A daylight saving change inside the week shifts the bars before it by
          // that hour, which the tooltip's exact times show.
          alignOffsetSeconds: -new Date(read.windowEnd * 1000).getTimezoneOffset() * 60,
        }),
      };
    },
  });

  return {
    summary: query.data,
    funds: FUNDS.map(
      (fund, index): ActivityFund => ({
        fund,
        shareDecimals: shareQuery.data?.[index * 2]?.result as number | undefined,
        shareSymbol: shareQuery.data?.[index * 2 + 1]?.result as string | undefined,
      })
    ),
    isAvailable: PROTOCOL_ACTIVITY_AVAILABLE,
    isLoading: query.isLoading && !hasReadFailed(query),
    isFetching: query.isFetching,
    isError: hasReadFailed(query),
    refetch: query.refetch,
  };
}
