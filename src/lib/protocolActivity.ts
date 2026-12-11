import { type Address, type Hash, isAddressEqual } from 'viem';

/**
 * The protocol's fees and volume over a recent window, counted from the events the deployed
 * contracts emit. Nothing here reads a price, an indexer or a backend: every figure is a sum of
 * event fields, and the window is found on the chain by block time.
 *
 * Plain version: every mint, burn, swap and exit leaves a record on the chain. This reads the
 * records from the last day or week and adds them up.
 *
 * What is counted, and in what unit:
 *
 * - Mint, burn and swap volume, in DFiUSD, from the reserve manager's `Mint(recipient,
 *   mintAmount, scaledReserves, feesPaid)`, `Burn(recipient, burnAmount, scaledReserves,
 *   feesPaid)` and `Swap(asset, deltaScaled)`. A swap is `swapTowardsTarget`, the reserve
 *   manager's at-par rebalancing swap; its signed delta is the DFiUSD minted or burned against
 *   the asset, so its size is the volume. Trades in a Uniswap pool are not the reserve manager's
 *   and are not counted. A mint or burn sent through the mint and burn router is the reserve
 *   manager's `Mint` or `Burn` like any other, naming the router as recipient, and the router's own
 *   `MintRouted` or `BurnRouted` after it is not read, so each is counted once.
 * - Exit volume, in savings shares, from each savings vault's `RedeemInKind`, kept per fund: each
 *   fund's share is its own token, so shares of two funds are never added together. An exit hands over
 *   a slice of every holding rather than an amount of anything, so the shares it burns are the
 *   one honest measure of its size; the DFiUSD in its `Withdraw` event, and `RedeemInKind`'s own
 *   `indexDelivered`, count only the DFiUSD legs and leave out every other in-kind slice.
 * - Protocol fees: the reserve manager's mint and burn fees (`feesPaid`, in DFiUSD), which stay
 *   in the reserves as surplus the treasury can sweep, and the vault's management fee
 *   (`ManagementFeeAccrued(feeShares)`, in shares minted to the fee recipient). The vault's
 *   deposit and withdraw fees are not protocol fees: they stay in the vault with its holders.
 */

/**
 * The windows the panel offers, each with the bucket size its chart is drawn in.
 *
 * Bounded to a week on purpose. Everything is read from the wallet's own RPC with no indexer, and
 * a week on mainnet is about 50,400 blocks, eleven `getLogs` calls in `LOG_CHUNK_BLOCKS` ranges;
 * a month would be four times that on every first open.
 */
export const ACTIVITY_WINDOWS = {
  '24h': { label: '24 hours', seconds: 24 * 60 * 60, bucketSeconds: 60 * 60 },
  '7d': { label: '7 days', seconds: 7 * 24 * 60 * 60, bucketSeconds: 24 * 60 * 60 },
} as const;

export type ActivityWindowKey = keyof typeof ACTIVITY_WINDOWS;

export type ActivityKind = 'mint' | 'burn' | 'swap' | 'exit' | 'managementFee';

/**
 * One counted event. `amount` is DFiUSD for a mint, burn or swap and shares for an exit or a
 * management fee accrual, raw in the token's own decimals; `fee` is the DFiUSD fee a mint or burn
 * paid, and zero for everything else. `vault` is the savings vault an exit or a management fee
 * accrual came from, whose shares `amount` counts, and absent for the reserve manager's events.
 */
export type ProtocolActivity = {
  kind: ActivityKind;
  timestamp: number;
  amount: bigint;
  fee: bigint;
  vault?: Address;
};

/** A log as `getLogs` returns it with its ABI: the emitter, the event's name and its fields. */
export type DecodedActivityLog = {
  address: Address;
  eventName: string;
  args: Record<string, unknown>;
  blockNumber: bigint | null;
  /**
   * The block's time, which some nodes (anvil among them) attach to each log as a hex string.
   * Absent on nodes that do not, and then the block is read instead.
   */
  blockTimestamp?: unknown;
};

/** The reserve manager and every savings vault whose events are counted. */
export type ActivityContracts = { reserveManager: Address; savingsVaults: readonly Address[] };

/** The events read, and which contract each must come from to be counted. */
export const ACTIVITY_EVENTS = {
  reserveManager: ['Mint', 'Burn', 'Swap'],
  savingsVault: ['RedeemInKind', 'ManagementFeeAccrued'],
} as const;

const asBigint = (value: unknown): bigint | null => (typeof value === 'bigint' ? value : null);

/**
 * A decoded log as the activity it records, or null when it is not one of the counted events
 * from the contract that owns it. A `Swap` from anything but the reserve manager is someone
 * else's swap.
 */
export const toProtocolActivity = (
  log: DecodedActivityLog,
  timestamp: number,
  contracts: ActivityContracts
): ProtocolActivity | null => {
  const fromReserveManager = isAddressEqual(log.address, contracts.reserveManager);
  const fromVault = contracts.savingsVaults.some((vault) => isAddressEqual(log.address, vault));
  const { args } = log;

  if (fromReserveManager && (log.eventName === 'Mint' || log.eventName === 'Burn')) {
    const amount = asBigint(log.eventName === 'Mint' ? args.mintAmount : args.burnAmount);
    const fee = asBigint(args.feesPaid);
    if (amount == null || fee == null) return null;
    return { kind: log.eventName === 'Mint' ? 'mint' : 'burn', timestamp, amount, fee };
  }
  if (fromReserveManager && log.eventName === 'Swap') {
    const delta = asBigint(args.deltaScaled);
    if (delta == null) return null;
    return { kind: 'swap', timestamp, amount: delta < 0n ? -delta : delta, fee: 0n };
  }
  if (fromVault && log.eventName === 'RedeemInKind') {
    const shares = asBigint(args.shares);
    if (shares == null) return null;
    return { kind: 'exit', timestamp, amount: shares, fee: 0n, vault: log.address };
  }
  if (fromVault && log.eventName === 'ManagementFeeAccrued') {
    const feeShares = asBigint(args.feeShares);
    if (feeShares == null) return null;
    return { kind: 'managementFee', timestamp, amount: feeShares, fee: 0n, vault: log.address };
  }
  return null;
};

/** One savings vault's share-denominated figures over the window, and how many exits it had. */
export type VaultActivityTotals = {
  exitShares: bigint;
  managementFeeShares: bigint;
  exits: number;
};

export type ActivityTotals = {
  /** DFiUSD, raw. */
  mintVolume: bigint;
  burnVolume: bigint;
  swapVolume: bigint;
  mintFees: bigint;
  burnFees: bigint;
  /**
   * Each savings vault's exit volume and management fee, in that vault's own shares, raw, keyed by
   * the vault's lowercased address. A vault with no such event in the window has no entry.
   */
  byVault: Record<string, VaultActivityTotals>;
  /** How many of each event were counted. A management fee accrual of zero shares counts too. */
  counts: Record<ActivityKind, number>;
};

/**
 * One bar of the chart: the DFiUSD figures of the activity stamped at or after `start` and before
 * `end`. The last bar also takes the window's closing second, so every second of the window is in
 * exactly one bar.
 */
export type ActivityBucket = {
  start: number;
  end: number;
  mintVolume: bigint;
  burnVolume: bigint;
  swapVolume: bigint;
  mintFees: bigint;
  burnFees: bigint;
};

const emptyTotals = (): ActivityTotals => ({
  mintVolume: 0n,
  burnVolume: 0n,
  swapVolume: 0n,
  mintFees: 0n,
  burnFees: 0n,
  byVault: {},
  counts: { mint: 0, burn: 0, swap: 0, exit: 0, managementFee: 0 },
});

/**
 * The bar boundaries strictly inside the window: every multiple of `bucketSeconds`, shifted by
 * `alignOffsetSeconds`, between its two ends. With the viewer's offset from UTC a daily bar is a
 * calendar day on their clock and an hourly bar an hour on it, so the bar labelled "Oct 3" holds
 * Oct 3 rather than the day up to some time on Oct 3. The window's ends are not moved to fit:
 * its first and last bars are the parts of a day, or an hour, the window reaches.
 */
const bucketBoundaries = (
  windowStart: number,
  windowEnd: number,
  bucketSeconds: number,
  alignOffsetSeconds: number
): number[] => {
  const boundaries: number[] = [];
  let boundary =
    Math.floor((windowStart + alignOffsetSeconds) / bucketSeconds + 1) * bucketSeconds -
    alignOffsetSeconds;
  for (; boundary < windowEnd; boundary += bucketSeconds) boundaries.push(boundary);
  return boundaries;
};

/**
 * The activity inside `[windowStart, windowEnd]`, summed, and cut into bars of `bucketSeconds`
 * aligned to the viewer's clock (`alignOffsetSeconds` east of UTC; see `bucketBoundaries`).
 *
 * Anything outside the window is left out rather than clamped into an end bar.
 */
export const summarizeActivity = (
  activity: readonly ProtocolActivity[],
  {
    windowStart,
    windowEnd,
    bucketSeconds,
    alignOffsetSeconds = 0,
  }: {
    windowStart: number;
    windowEnd: number;
    bucketSeconds: number;
    alignOffsetSeconds?: number;
  }
): { totals: ActivityTotals; buckets: ActivityBucket[] } => {
  const totals = emptyTotals();

  const edges = [
    windowStart,
    ...bucketBoundaries(windowStart, windowEnd, bucketSeconds, alignOffsetSeconds),
    windowEnd,
  ];
  const buckets: ActivityBucket[] = edges.slice(0, -1).map((start, index) => ({
    start,
    end: edges[index + 1],
    mintVolume: 0n,
    burnVolume: 0n,
    swapVolume: 0n,
    mintFees: 0n,
    burnFees: 0n,
  }));

  for (const item of activity) {
    if (item.timestamp < windowStart || item.timestamp > windowEnd) continue;

    totals.counts[item.kind] += 1;
    // The last bar whose start is at or before the event; the window's closing second lands in
    // the last bar because no bar starts after it.
    let index = buckets.length - 1;
    while (index > 0 && buckets[index].start > item.timestamp) index -= 1;
    const bucket = buckets[index];

    switch (item.kind) {
      case 'mint':
        totals.mintVolume += item.amount;
        totals.mintFees += item.fee;
        bucket.mintVolume += item.amount;
        bucket.mintFees += item.fee;
        break;
      case 'burn':
        totals.burnVolume += item.amount;
        totals.burnFees += item.fee;
        bucket.burnVolume += item.amount;
        bucket.burnFees += item.fee;
        break;
      case 'swap':
        totals.swapVolume += item.amount;
        bucket.swapVolume += item.amount;
        break;
      case 'exit':
      case 'managementFee': {
        if (item.vault == null) break;
        const key = item.vault.toLowerCase();
        const vaultTotals = (totals.byVault[key] ??= {
          exitShares: 0n,
          managementFeeShares: 0n,
          exits: 0,
        });
        if (item.kind === 'exit') {
          vaultTotals.exitShares += item.amount;
          vaultTotals.exits += 1;
        } else {
          vaultTotals.managementFeeShares += item.amount;
        }
        break;
      }
    }
  }

  return { totals, buckets };
};

/** A block's number, time and hash: all the window search and the cache check need of it. */
export type BlockStamp = { number: bigint; timestamp: number; hash: Hash };

/**
 * What reading the window needs from a node, kept this narrow so the search, the chunking and the
 * cache can be tested against a made-up chain.
 */
export type ActivityReader = {
  latestBlock: () => Promise<BlockStamp>;
  blockAt: (blockNumber: bigint) => Promise<BlockStamp>;
  /** The counted events emitted in `[fromBlock, toBlock]`, decoded. */
  logsBetween: (fromBlock: bigint, toBlock: bigint) => Promise<DecodedActivityLog[]>;
};

/**
 * The first block stamped at or after `timestamp`, given that `latest` is.
 *
 * Alternates a guess by interpolation, which lands within a block or two on a chain with a steady
 * block time such as mainnet's twelve seconds, with a plain halving, which bounds the reads at
 * twice a binary search's on a chain whose gaps are irregular, like a local one that mines only
 * when a transaction arrives. Correct on any chain whose block times never go backwards.
 *
 * `floor` is a block already known to be at or before the answer, such as the previous read's
 * start of the same window, which narrows the search; a floor that turns out to be past the
 * answer is ignored.
 */
export const firstBlockAtOrAfter = async (
  readBlock: (blockNumber: bigint) => Promise<BlockStamp>,
  timestamp: number,
  latest: BlockStamp,
  floor = 0n
): Promise<bigint> => {
  let low = floor > 0n && floor < latest.number ? await readBlock(floor) : await readBlock(0n);
  if (low.timestamp >= timestamp && low.number > 0n) low = await readBlock(0n);
  if (low.timestamp >= timestamp) return low.number;

  // From here block `low` is stamped before the window and block `high` inside it.
  let high = latest;
  for (let interpolate = true; high.number - low.number > 1n; interpolate = !interpolate) {
    let guess = (low.number + high.number) / 2n;
    if (interpolate && high.timestamp > low.timestamp) {
      const fraction = BigInt(timestamp - low.timestamp);
      const span = BigInt(high.timestamp - low.timestamp);
      guess = low.number + ((high.number - low.number) * fraction) / span;
    }
    if (guess <= low.number) guess = low.number + 1n;
    if (guess >= high.number) guess = high.number - 1n;

    const probe = await readBlock(guess);
    if (probe.timestamp >= timestamp) high = probe;
    else low = probe;
  }
  return high.number;
};

/**
 * The block range each `getLogs` call asks for: the same 5,000 blocks the allocator dashboard's log
 * scans use, inside what common public providers serve. A node with a lower cap refuses it, and
 * the refused range is halved and retried, down to a single block.
 */
export const LOG_CHUNK_BLOCKS = 5_000n;

/**
 * Every counted log in `[fromBlock, toBlock]`, in ranges the node will serve.
 *
 * A range the node refuses is halved and asked again, and the smaller size is kept for the rest
 * of the walk. A single block it still refuses fails the whole read: totals missing a range
 * would understate the window while looking complete, so there are no totals instead.
 */
export const logsInServableRanges = async (
  logsBetween: ActivityReader['logsBetween'],
  fromBlock: bigint,
  toBlock: bigint,
  initialSpan: bigint = LOG_CHUNK_BLOCKS
): Promise<DecodedActivityLog[]> => {
  const logs: DecodedActivityLog[] = [];
  let span = initialSpan;
  let cursor = fromBlock;
  while (cursor <= toBlock) {
    const end = cursor + span - 1n < toBlock ? cursor + span - 1n : toBlock;
    try {
      logs.push(...(await logsBetween(cursor, end)));
      cursor = end + 1n;
    } catch (error) {
      if (end === cursor) throw error;
      span = (end - cursor + 1n) / 2n;
    }
  }
  return logs;
};

/** A log's block time when the node attached one, as a hex or decimal string or a number. */
const attachedTimestamp = (log: DecodedActivityLog): number | null => {
  const raw = log.blockTimestamp;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'bigint') return Number(raw);
  if (typeof raw === 'string' && raw.length > 0) {
    const parsed = Number(raw.startsWith('0x') ? BigInt(raw) : raw);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};

/** A counted event and the block it is in. */
export type ScannedActivity = ProtocolActivity & { blockNumber: bigint };

/**
 * What one page session has already read off one chain, kept in memory only and never stored:
 * the counted events in a contiguous block range, and the block stamps read on the way, which
 * cannot change while the chain keeps the same history.
 */
export type ActivityCache = {
  scan?: {
    fromBlock: bigint;
    toBlock: bigint;
    /** The hash of `toBlock` when it was read, which tells a later read the history still holds. */
    toBlockHash: Hash;
    activity: ScannedActivity[];
  };
  blocks: Map<bigint, BlockStamp>;
  /** Each window's opening block from the last read, the floor for the next search. */
  windowStarts: Map<number, bigint>;
  /** Settles when the read in progress on this cache has finished, so the next one waits for it. */
  queue: Promise<void>;
};

export const emptyActivityCache = (): ActivityCache => ({
  blocks: new Map(),
  windowStarts: new Map(),
  queue: Promise.resolve(),
});

export type ActivityWindowRead = {
  /** The window's ends in seconds of chain time: the newest block's time, and that less the window. */
  windowStart: number;
  windowEnd: number;
  /** The blocks counted, inclusive: the first stamped inside the window, through the newest. */
  fromBlock: bigint;
  toBlock: bigint;
  /**
   * The chain's first block is stamped after the window opens, so the chain has existed for less
   * than the window and the totals cover its whole history rather than the full span.
   */
  chainStartsInsideWindow: boolean;
  /** Block 0's time when the window reaches it, otherwise undefined: there is nothing to say. */
  chainStart?: number;
  activity: ProtocolActivity[];
};

type ActivityWindowRequest = {
  reader: ActivityReader;
  windowSeconds: number;
  contracts: ActivityContracts;
  cache: ActivityCache;
};

/**
 * Reads the window that ends at the newest block and reaches back `windowSeconds` of chain time.
 *
 * The window is measured by the chain's own clock, not the browser's, so its two ends are the
 * times the blocks carry. A local chain that has been fast-forwarded reads as the days it says it
 * is on, and the panel prints those dates rather than calling it "now".
 *
 * `cache` makes a repeat read cheap: only blocks past the last read, and any older part of a
 * longer window, are asked for, and a block's time is read once. Before the cached events are
 * trusted, the last block read is fetched again and its hash compared, so a chain that was reset
 * or reorganised under the page is read again from scratch rather than mixed with the old one.
 *
 * Reads that share a cache run one at a time, each starting once the one before it has finished,
 * because a read rewrites the cache between its awaits: a 24-hour read started while a 7-day read
 * is still fetching would otherwise drop the older days from the 7-day totals.
 *
 * Plain version: the second time, only the new blocks are read. If the chain's past changed, the
 * saved copy is thrown away first. Two reads never change the saved copy at the same time.
 */
export const readActivityWindow = (request: ActivityWindowRequest): Promise<ActivityWindowRead> => {
  const read = request.cache.queue.then(() => readActivityWindowAlone(request));
  request.cache.queue = read.then(
    () => undefined,
    () => undefined
  );
  return read;
};

const readActivityWindowAlone = async ({
  reader,
  windowSeconds,
  contracts,
  cache,
}: ActivityWindowRequest): Promise<ActivityWindowRead> => {
  const latest = await reader.latestBlock();

  const previous = cache.scan;
  const historyHolds =
    previous != null &&
    latest.number >= previous.toBlock &&
    (latest.number === previous.toBlock
      ? latest.hash
      : (await reader.blockAt(previous.toBlock)).hash) === previous.toBlockHash;
  if (!historyHolds) {
    cache.scan = undefined;
    cache.blocks.clear();
    cache.windowStarts.clear();
  }

  cache.blocks.set(latest.number, latest);
  const readBlock = async (blockNumber: bigint) => {
    const known = cache.blocks.get(blockNumber);
    if (known != null) return known;
    const stamp = await reader.blockAt(blockNumber);
    cache.blocks.set(blockNumber, stamp);
    return stamp;
  };

  const windowEnd = latest.timestamp;
  const windowStart = windowEnd - windowSeconds;
  const fromBlock = await firstBlockAtOrAfter(
    readBlock,
    windowStart,
    latest,
    cache.windowStarts.get(windowSeconds)
  );
  cache.windowStarts.set(windowSeconds, fromBlock);

  const scanned = cache.scan;
  const ranges: [bigint, bigint][] =
    scanned == null
      ? [[fromBlock, latest.number]]
      : [
          ...(fromBlock < scanned.fromBlock
            ? ([[fromBlock, scanned.fromBlock - 1n]] as [bigint, bigint][])
            : []),
          ...(latest.number > scanned.toBlock
            ? ([[scanned.toBlock + 1n, latest.number]] as [bigint, bigint][])
            : []),
        ];

  const fresh: ScannedActivity[] = [];
  for (const [rangeStart, rangeEnd] of ranges) {
    for (const log of await logsInServableRanges(reader.logsBetween, rangeStart, rangeEnd)) {
      if (log.blockNumber == null) continue;
      const timestamp = attachedTimestamp(log) ?? (await readBlock(log.blockNumber)).timestamp;
      const item = toProtocolActivity(log, timestamp, contracts);
      if (item != null) fresh.push({ ...item, blockNumber: log.blockNumber });
    }
  }

  /*
   * Kept from the earliest block any window read this session still opens at, so a page left
   * open for days holds a week of events rather than everything since it loaded.
   */
  const keepFrom = [...cache.windowStarts.values()].reduce(
    (earliest, start) => (start < earliest ? start : earliest),
    fromBlock
  );
  const activity = [...(scanned?.activity ?? []), ...fresh].filter(
    (item) => item.blockNumber >= keepFrom
  );
  const coveredFrom =
    scanned == null || fromBlock < scanned.fromBlock ? fromBlock : scanned.fromBlock;
  cache.scan = {
    fromBlock: keepFrom > coveredFrom ? keepFrom : coveredFrom,
    toBlock: latest.number,
    toBlockHash: latest.hash,
    activity,
  };
  for (const blockNumber of cache.blocks.keys()) {
    if (blockNumber !== 0n && blockNumber < keepFrom) cache.blocks.delete(blockNumber);
  }

  const chainStartsInsideWindow = fromBlock === 0n && (await readBlock(0n)).timestamp > windowStart;
  return {
    windowStart,
    windowEnd,
    fromBlock,
    toBlock: latest.number,
    chainStartsInsideWindow,
    chainStart: chainStartsInsideWindow ? (await readBlock(0n)).timestamp : undefined,
    activity: activity
      .filter((item) => item.blockNumber >= fromBlock)
      .map(({ kind, timestamp, amount, fee, vault }) => ({
        kind,
        timestamp,
        amount,
        fee,
        ...(vault == null ? {} : { vault }),
      })),
  };
};
