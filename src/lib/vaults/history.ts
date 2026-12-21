// Ported from v2-interface (src/lib/miscVaults/history.ts), unchanged but for how `measureYearlyRate` reads block 0 and
// that it also gives the window's growth and blocks.
import type { Abi, Address, PublicClient } from 'viem';

/**
 * A vault's past, read from the chain: the block its contract appeared in, and its rate measured
 * from how its share price moved.
 *
 * The vault list carries no deployment block, and the vaults keep no record of their own start,
 * so the block is found by asking whether the address had code at a block, halving the range each
 * time (about thirty reads for a chain of a billion blocks). It bounds every log scan of the vault
 * and the start of the rate's window.
 *
 * Asking for code at an old block needs the node to still hold that block's state, and most nodes
 * do not: a full node keeps about the last 128 blocks of it, and anvil the last few thousand. Logs
 * and block headers are kept for good, so only this search and the rate's old price read depend on
 * it. A read the node does not answer steers the search toward newer blocks, as "no code" does, so
 * it stays in the range the node holds. If the block just before the first one with code was
 * answered "no code", the answer is exact. If it was not answered, the vault may be older than
 * anything the node remembers, so the search answers block 0, marked as not exact: a log scan from
 * there misses nothing.
 *
 * Plain version: to know where to start looking through a vault's history, the app finds the
 * first block where the vault existed, by checking the middle of the range again and again. If the
 * network cannot say whether the vault was there just before that block, the app starts looking
 * from the very first block rather than giving up, so it never skips one of your requests.
 */

/**
 * True or false as the node answers, undefined when it does not answer for that block, asked a
 * second time so one passing failure does not count as a forgotten block.
 */
export const hasCodeAt = async (client: PublicClient, address: Address, blockNumber: bigint) => {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const code = await client.getCode({ address, blockNumber });
      return code != null && code !== '0x';
    } catch {
      continue;
    }
  }
  return undefined;
};

export type CreationBlock = {
  /** The block the vault's contract appeared in, or a block before it when `exact` is false. */
  block: bigint;
  /**
   * False when the node did not answer for the block just before the first one with code, so
   * `block` is 0: safe to scan logs from, but not the vault's age.
   */
  exact: boolean;
};

/**
 * The first block at which `address` has code, at or below `head`, which must have code; or block
 * 0, not exact, when the node does not answer for the block just before it.
 */
export async function findCreationBlock(
  client: PublicClient,
  address: Address,
  head: bigint
): Promise<CreationBlock> {
  let withoutCode = -1n;
  let withCode = head;
  // Whether `withoutCode` rests on a "no code" answer (the block before 0 counts as one).
  let withoutCodeAnswered = true;
  while (withCode - withoutCode > 1n) {
    const middle = (withoutCode + withCode) / 2n;
    const answer = await hasCodeAt(client, address, middle);
    if (answer === true) {
      withCode = middle;
    } else {
      withoutCode = middle;
      withoutCodeAnswered = answer === false;
    }
  }
  return withoutCodeAnswered ? { block: withCode, exact: true } : { block: 0n, exact: false };
}

/** The last block whose timestamp is at or before `timestamp`, between `from` and `head`. */
export async function findBlockAtOrBefore(
  client: PublicClient,
  timestamp: bigint,
  from: bigint,
  head: { number: bigint; timestamp: bigint }
): Promise<bigint> {
  if (head.timestamp <= timestamp) return head.number;
  let atOrBefore = from;
  let after = head.number;
  while (after - atOrBefore > 1n) {
    const middle = (atOrBefore + after) / 2n;
    const block = await client.getBlock({ blockNumber: middle });
    if (block.timestamp <= timestamp) atOrBefore = middle;
    else after = middle;
  }
  return atOrBefore;
}

/** How far back the rate is measured, when the vault is that old. */
export const RATE_WINDOW_SECONDS = 30n * 24n * 60n * 60n;

/**
 * The shortest history a rate is measured over. A shorter one is not shown: a week-old vault whose
 * price moved once (a donation, a reward paid in one lump) would otherwise annualize one event
 * into a rate of thousands of percent.
 */
export const SHORTEST_RATE_WINDOW_SECONDS = 7n * 24n * 60n * 60n;

const SECONDS_PER_YEAR = 365.25 * 24 * 60 * 60;

export type MeasuredRate =
  | {
      status: 'measured';
      /** The yearly rate the share price grew at over the window, compounded: 0.045 is 4.5% a year. */
      yearlyRate: number;
      windowSeconds: number;
      /** The price at the window's end over the price at its start, and the blocks those were read at. */
      growth: number;
      fromBlock: bigint;
      toBlock: bigint;
    }
  /**
   * The vault has less history than the shortest window. `historyIsAtMost` when its creation block
   * is not exact, so its history is at most `historySeconds` long.
   */
  | { status: 'too-new'; historySeconds: number; historyIsAtMost: boolean }
  /** The node no longer holds the vault's older state, so its past share price cannot be read. */
  | { status: 'no-history' };

/**
 * The yearly rate a vault's share price grew at, in its own asset, over the last
 * `RATE_WINDOW_SECONDS` or since it was created, whichever is shorter: `convertToAssets` of one
 * share at the start of the window and now, compounded up to a year.
 *
 * Measured, never promised: it says what holding a share earned in the asset over that time. A
 * request-and-claim vault settles at the price of the settlement moment, so for it this is the
 * price's growth, not what any one request earned.
 *
 * Plain version: how much one share's worth went up, in the vault's own coin, over the last month
 * or so, scaled up to a year.
 */
export async function measureYearlyRate({
  client,
  vault,
  abi,
  shareDecimals,
  creation,
  head,
}: {
  client: PublicClient;
  vault: Address;
  abi: Abi;
  shareDecimals: number;
  creation: CreationBlock;
  head: { number: bigint; timestamp: bigint };
}): Promise<MeasuredRate> {
  const creationBlock = creation.block;
  const created = await client.getBlock({ blockNumber: creationBlock });
  const historySeconds = head.timestamp - created.timestamp;
  const tooNew = {
    status: 'too-new',
    historySeconds: Number(historySeconds),
    historyIsAtMost: !creation.exact,
  } as const;
  if (historySeconds < SHORTEST_RATE_WINDOW_SECONDS) return tooNew;

  const startBlock =
    historySeconds <= RATE_WINDOW_SECONDS
      ? creationBlock
      : await findBlockAtOrBefore(
          client,
          head.timestamp - RATE_WINDOW_SECONDS,
          creationBlock,
          head
        );
  const start =
    startBlock === creationBlock ? created : await client.getBlock({ blockNumber: startBlock });
  const windowSeconds = Number(head.timestamp - start.timestamp);

  const oneShare = 10n ** BigInt(shareDecimals);
  const priceAt = (blockNumber: bigint) =>
    client.readContract({
      address: vault,
      abi,
      functionName: 'convertToAssets',
      args: [oneShare],
      // This app's viem (2.23) sends a call at `blockNumber: 0n` as a call at the latest block, which would make the
      // window's start price today's and the rate 0%. Block 0 is the window's start when the node no longer holds the
      // vault's early state (`creation.exact` false on a chain under 30 days old), so it is asked for by name.
      ...(blockNumber === 0n ? { blockTag: 'earliest' as const } : { blockNumber }),
    }) as Promise<bigint>;
  let startPrice: bigint;
  let endPrice: bigint;
  try {
    [startPrice, endPrice] = await Promise.all([priceAt(startBlock), priceAt(head.number)]);
  } catch (error) {
    // Asked of the node itself, since it may forget the start block after the creation search.
    if ((await hasCodeAt(client, vault, startBlock)) === undefined) return { status: 'no-history' };
    throw error;
  }
  if (startPrice === 0n) return tooNew;

  // The ratio to twelve decimals in integers first, so a large price keeps its low digits.
  const growth = Number((endPrice * 10n ** 12n) / startPrice) / 1e12;
  return {
    status: 'measured',
    yearlyRate: growth ** (SECONDS_PER_YEAR / windowSeconds) - 1,
    windowSeconds,
    growth,
    fromBlock: startBlock,
    toBlock: head.number,
  };
}
