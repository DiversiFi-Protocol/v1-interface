import { type Address, type Hex, isAddress, isHex, type Log } from 'viem';

/**
 * The log scan that finds a wallet's requests at the vault kinds whose contracts keep no list of them
 * (`./requests.ts`), ported from v2-interface's `hooks/WalletHoldings/logScan.ts`: chunked from the vault's creation
 * block, and remembered so each refresh asks the node only for the blocks it has not seen.
 *
 * A public node refuses one `eth_getLogs` over a long history, so a scan is split into `LOG_SCAN_CHUNK_BLOCKS` ranges,
 * and a range the node still refuses is split in half until it answers or is down to `LOG_SCAN_SMALLEST_RANGE_BLOCKS`.
 *
 * What a scan found is kept in memory and in local storage, with the block it ran through and that block's hash, and
 * the hash of an anchor block `LOG_SCAN_REORG_OVERLAP_BLOCKS` below it. The next scan reads again from the anchor up,
 * so a reorganisation shorter than the overlap is replaced, and checks the anchor's hash first: a chain that was
 * reset, or reorganised deeper than the overlap, no longer has that block, and the scan starts over.
 *
 * Scans of one key run one at a time, each from where the last one got to, so reads of two blocks never ask for the
 * same history twice, and what is kept only ever reaches further.
 *
 * Plain version: the first visit reads the vault's whole history in pieces. After that the browser remembers what it
 * found, and each refresh only reads the newest blocks again. If the chain changed underneath, it reads everything
 * again.
 */

/** Largest block range asked of the node in one `eth_getLogs`. */
export const LOG_SCAN_CHUNK_BLOCKS = 5_000n;

/** Blocks read again below the last scanned block, so a short reorganisation is replaced. */
export const LOG_SCAN_REORG_OVERLAP_BLOCKS = 64n;

/** The smallest range a refused request is split down to before the scan gives up on it. */
export const LOG_SCAN_SMALLEST_RANGE_BLOCKS = 64n;

/** How many chunks are asked for at once on a first scan. */
const LOG_SCAN_CHUNKS_AT_ONCE = 4;

/** A log as kept: only what decoding and ordering need, in a form JSON can hold. */
export type StoredLog = {
  address: Address;
  topics: Hex[];
  data: Hex;
  blockNumber: string;
  logIndex: number;
  /**
   * The transaction the log came from, for a list that links to it. Optional: scans remembered
   * before it was kept have none, and nothing that decodes a log needs it.
   */
  transactionHash?: Hex;
};

export type ScanRecord = {
  /** The last block the logs cover, as a decimal string, and its hash when it was scanned. */
  scannedThroughBlock: string;
  scannedThroughHash: Hex;
  /** A block the overlap below the last one, and its hash: the next scan checks it is still there. */
  anchorBlock: string;
  anchorHash: Hex;
  logs: StoredLog[];
};

/** Where scans are remembered. The default keeps them in memory and in local storage. */
export type LogScanCache = {
  get: (key: string) => ScanRecord | undefined;
  set: (key: string, record: ScanRecord) => void;
  forget: (key: string) => void;
};

export type LogScanResult = {
  /** Every log through `readThrough`, and none past it. */
  logs: StoredLog[];
  /**
   * Kept from an earlier scan, of blocks past `readThrough` that did not read again. A reorganisation may have replaced
   * them since, so one of these names something to ask the chain about and settles nothing by itself.
   */
  unverified: StoredLog[];
  /** False when part of the range did not read. */
  complete: boolean;
  /** The last block `logs` covers, from the deployment block on; undefined when no block is. */
  readThrough: bigint | undefined;
};

/** Inclusive ranges covering `[fromBlock, toBlock]`, each at most `chunkBlocks` long. */
export const blockChunks = (
  fromBlock: bigint,
  toBlock: bigint,
  chunkBlocks: bigint = LOG_SCAN_CHUNK_BLOCKS
): [bigint, bigint][] => {
  if (chunkBlocks <= 0n) throw new RangeError('chunk size must be positive');
  const chunks: [bigint, bigint][] = [];
  for (let start = fromBlock; start <= toBlock; start += chunkBlocks) {
    const end = start + chunkBlocks - 1n;
    chunks.push([start, end < toBlock ? end : toBlock]);
  }
  return chunks;
};

/** The block `LOG_SCAN_REORG_OVERLAP_BLOCKS` below `block`, but never before `deploymentBlock`. */
export const overlapStart = (block: bigint, deploymentBlock: bigint): bigint => {
  const start = block > LOG_SCAN_REORG_OVERLAP_BLOCKS ? block - LOG_SCAN_REORG_OVERLAP_BLOCKS : 0n;
  return start > deploymentBlock ? start : deploymentBlock;
};

const STORAGE_PREFIX = 'diversifi:vaults:log-scan:v1:';

const memory = new Map<string, ScanRecord>();

const isDecimal = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{1,30}$/.test(value);

const isBlockHash = (value: unknown): value is Hex =>
  typeof value === 'string' && isHex(value, { strict: true }) && value.length === 66;

const isStoredLog = (value: unknown): value is StoredLog => {
  if (typeof value !== 'object' || value == null) return false;
  const log = value as Partial<StoredLog>;
  return (
    typeof log.address === 'string' &&
    isAddress(log.address, { strict: false }) &&
    Array.isArray(log.topics) &&
    log.topics.length > 0 &&
    log.topics.length <= 4 &&
    log.topics.every(isBlockHash) &&
    typeof log.data === 'string' &&
    isHex(log.data, { strict: true }) &&
    isDecimal(log.blockNumber) &&
    Number.isSafeInteger(log.logIndex) &&
    (log.logIndex ?? -1) >= 0 &&
    (log.transactionHash === undefined || isBlockHash(log.transactionHash))
  );
};

/** Whether a kept record has every field the scan relies on, each in its expected form. */
export const isScanRecord = (value: unknown): value is ScanRecord => {
  if (typeof value !== 'object' || value == null) return false;
  const record = value as Partial<ScanRecord>;
  return (
    isDecimal(record.scannedThroughBlock) &&
    isBlockHash(record.scannedThroughHash) &&
    isDecimal(record.anchorBlock) &&
    isBlockHash(record.anchorHash) &&
    BigInt(record.anchorBlock) <= BigInt(record.scannedThroughBlock) &&
    Array.isArray(record.logs) &&
    record.logs.every(isStoredLog)
  );
};

/**
 * Memory first, then local storage. Storage can be missing, full or blocked (a private window, a
 * preview), and every access is guarded: losing it costs a rescan, never a wrong answer.
 */
export const browserLogScanCache: LogScanCache = {
  get: (key) => {
    const remembered = memory.get(key);
    if (remembered != null) return remembered;
    try {
      const raw = globalThis.localStorage?.getItem(STORAGE_PREFIX + key);
      if (raw == null) return undefined;
      const parsed: unknown = JSON.parse(raw);
      if (!isScanRecord(parsed)) {
        globalThis.localStorage?.removeItem(STORAGE_PREFIX + key);
        return undefined;
      }
      memory.set(key, parsed);
      return parsed;
    } catch {
      return undefined;
    }
  },
  set: (key, record) => {
    memory.set(key, record);
    try {
      globalThis.localStorage?.setItem(STORAGE_PREFIX + key, JSON.stringify(record));
    } catch {
      // Memory still has it for this visit.
    }
  },
  forget: (key) => {
    memory.delete(key);
    try {
      globalThis.localStorage?.removeItem(STORAGE_PREFIX + key);
    } catch {
      // Nothing kept there to forget.
    }
  },
};

type RawLog = {
  address: Address;
  topics: readonly Hex[];
  data: Hex;
  blockNumber: bigint | null;
  logIndex: number | null;
  transactionHash?: Hex | null;
};

const storedOf = (log: RawLog): StoredLog | null =>
  log.blockNumber == null || log.logIndex == null
    ? null
    : {
        address: log.address,
        topics: [...log.topics],
        data: log.data,
        blockNumber: log.blockNumber.toString(),
        logIndex: log.logIndex,
        ...(log.transactionHash == null ? {} : { transactionHash: log.transactionHash }),
      };

const byPosition = (a: StoredLog, b: StoredLog) => {
  const blockA = BigInt(a.blockNumber);
  const blockB = BigInt(b.blockNumber);
  if (blockA !== blockB) return blockA < blockB ? -1 : 1;
  return a.logIndex - b.logIndex;
};

type RangeRead = { logs: StoredLog[]; readThrough: bigint | undefined; failed: boolean };

/**
 * Reads `[fromBlock, toBlock]`, halving a range the node refuses until it answers or is down to
 * the smallest size. Reports how far it read without a gap, so the caller keeps only a prefix.
 * `ask` gives undefined once the scan is stopped, which fails the range without halving it.
 */
const readRange = async (
  ask: (fromBlock: bigint, toBlock: bigint) => Promise<readonly RawLog[] | undefined>,
  fromBlock: bigint,
  toBlock: bigint
): Promise<RangeRead> => {
  try {
    const answer = await ask(fromBlock, toBlock);
    if (answer == null) return { logs: [], readThrough: undefined, failed: true };
    const logs = answer.flatMap((log) => storedOf(log) ?? []);
    return { logs, readThrough: toBlock, failed: false };
  } catch {
    if (toBlock - fromBlock + 1n <= LOG_SCAN_SMALLEST_RANGE_BLOCKS) {
      return { logs: [], readThrough: undefined, failed: true };
    }
    const middle = fromBlock + (toBlock - fromBlock) / 2n;
    const lower = await readRange(ask, fromBlock, middle);
    if (lower.failed) return lower;
    const upper = await readRange(ask, middle + 1n, toBlock);
    return {
      logs: [...lower.logs, ...upper.logs],
      readThrough: upper.readThrough ?? lower.readThrough,
      failed: upper.failed,
    };
  }
};

const resultOf = (
  logs: StoredLog[],
  complete: boolean,
  readThrough: bigint | undefined
): LogScanResult => {
  const isRead = (log: StoredLog) => readThrough != null && BigInt(log.blockNumber) <= readThrough;
  return {
    logs: logs.filter(isRead),
    unverified: logs.filter((log) => !isRead(log)),
    complete,
    readThrough,
  };
};

type LogScan = {
  key: string;
  deploymentBlock: bigint;
  head: { number: bigint; hash: Hex };
  query: (fromBlock: bigint, toBlock: bigint) => Promise<readonly RawLog[]>;
  blockHashAt: (blockNumber: bigint) => Promise<Hex | undefined>;
  cache: LogScanCache;
  /** Stops the scan, as a failed chunk would, when the read it serves is cancelled. */
  signal?: AbortSignal;
};

/** The newest scan of each key still under way, which the next one of that key waits for. */
const lastScans = new Map<string, Promise<LogScanResult>>();

/**
 * Every log `query` returns from `deploymentBlock` through `head`, reading only what `cache` does
 * not already hold for `key`.
 *
 * `key` must name everything that shapes the query - the chain, the contracts asked and the
 * topics - because a remembered scan is only reused under the same key. `blockHashAt` reads a
 * block's hash, and the caller shares one across its scans so they check the same block once.
 *
 * Chunks are read in order, a few at a time. If one fails, the scan keeps every block before it,
 * remembers that far, and reports itself incomplete, so the next refresh resumes from there.
 * An aborted `signal` is treated the same way: nothing more is asked of the node or waited for, and
 * what was read before it is kept.
 */
export async function scanLogs(scan: LogScan): Promise<LogScanResult> {
  const { key } = scan;
  const result = (lastScans.get(key) ?? Promise.resolve()).then(
    () => scanFromKept(scan),
    () => scanFromKept(scan)
  );
  lastScans.set(key, result);
  try {
    return await result;
  } finally {
    if (lastScans.get(key) === result) lastScans.delete(key);
  }
}

async function scanFromKept({
  key,
  deploymentBlock,
  head,
  query,
  blockHashAt,
  cache,
  signal,
}: LogScan): Promise<LogScanResult> {
  if (head.number < deploymentBlock) return resultOf([], true, head.number);
  if (signal?.aborted) return resultOf([], false, undefined);
  const aborted = new Promise<undefined>((resolve) => {
    signal?.addEventListener('abort', () => resolve(undefined), { once: true });
  });

  // A request still unanswered when the scan is stopped is left behind, for the next scan is waiting. It is each request
  // that is, not the scan as a whole, so the ranges before it that did answer are kept.
  const ask = (fromBlock: bigint, toBlock: bigint) =>
    signal?.aborted
      ? Promise.resolve(undefined)
      : Promise.race([query(fromBlock, toBlock), aborted]);

  const hashAt = (blockNumber: bigint) =>
    blockNumber === head.number ? Promise.resolve(head.hash) : blockHashAt(blockNumber);

  const remembered = cache.get(key);
  let trusted: { anchor: bigint; through: bigint; throughHash: Hex; logs: StoredLog[] } | undefined;
  if (remembered != null) {
    const through = BigInt(remembered.scannedThroughBlock);
    // Past an older head, what is kept has not happened yet: a call run or cancelled there still waits at the head.
    const logs = remembered.logs.filter((log) => BigInt(log.blockNumber) <= head.number);
    const anchor = BigInt(remembered.anchorBlock);
    // A head behind the anchor means the chain was reset: nothing kept can be trusted. One only behind the last scan is
    // an older block read late, or a node a little behind, and the anchor still says whether it is the same chain.
    const anchorHashNow =
      anchor > head.number || anchor < deploymentBlock
        ? null
        : await Promise.race([hashAt(anchor), aborted]);
    // The check itself did not get an answer: keep what was kept, and say the scan is short.
    if (anchorHashNow === undefined) {
      return resultOf(logs, false, undefined);
    }
    if (anchorHashNow === remembered.anchorHash) {
      trusted = { anchor, through, throughHash: remembered.scannedThroughHash, logs };
    } else {
      cache.forget(key);
    }
  }

  // Nothing new since the last scan, and the block it ran through is still the head.
  if (trusted != null && trusted.through === head.number && trusted.throughHash === head.hash) {
    return resultOf(trusted.logs, true, head.number);
  }

  const fromBlock =
    trusted == null
      ? deploymentBlock
      : overlapStart(
          (trusted.through < head.number ? trusted.through : head.number) + 1n,
          deploymentBlock
        );
  const chunks = blockChunks(fromBlock, head.number);

  const found: StoredLog[] = [];
  let readThrough: bigint | undefined;
  let failed = false;
  for (let start = 0; start < chunks.length && !failed; start += LOG_SCAN_CHUNKS_AT_ONCE) {
    const batch = chunks.slice(start, start + LOG_SCAN_CHUNKS_AT_ONCE);
    const reads = await Promise.all(batch.map(([from, to]) => readRange(ask, from, to)));
    for (const read of reads) {
      found.push(...read.logs);
      if (read.readThrough != null) readThrough = read.readThrough;
      if (read.failed) {
        failed = true;
        break;
      }
    }
  }

  // Nothing read: what was kept is still given, but only the anchor's hash was checked, so it is known up to there.
  if (readThrough == null) {
    return resultOf(trusted?.logs ?? [], false, trusted?.anchor);
  }

  // Kept logs past a read that stopped short are given too, as unverified.
  const logs = [
    ...(trusted?.logs ?? []).filter(
      ({ blockNumber }) => BigInt(blockNumber) < fromBlock || BigInt(blockNumber) > readThrough
    ),
    ...found,
  ].sort(byPosition);

  // What is kept already reaches further, and its overlap is read again next time.
  if (trusted != null && readThrough < trusted.through) {
    return resultOf(logs, !failed, readThrough);
  }

  const anchorBlock = overlapStart(readThrough, deploymentBlock);
  const [throughHash, anchorHash] = await Promise.all([hashAt(readThrough), hashAt(anchorBlock)]);
  if (throughHash != null && anchorHash != null) {
    cache.set(key, {
      scannedThroughBlock: readThrough.toString(),
      scannedThroughHash: throughHash,
      anchorBlock: anchorBlock.toString(),
      anchorHash,
      logs,
    });
  }
  return resultOf(logs, !failed, readThrough);
}

/** Kept logs back in the shape viem decodes. Only the fields decoding reads are present. */
export const asLogs = (stored: readonly StoredLog[]) =>
  stored.map((log) => ({ ...log, blockNumber: BigInt(log.blockNumber) })) as unknown as Log[];
