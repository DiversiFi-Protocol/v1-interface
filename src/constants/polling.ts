/**
 * How often the reads that share a pace are made again, in milliseconds, fastest first. A read picks its tier by how
 * fast the fact it reads moves and how much a round of it costs, never by which screen shows it. The balance, swap,
 * mint, redeem and vault reads set an interval of their own beside each read.
 *
 * Plain version: this is how long the app waits before it asks the blockchain for news again.
 */
export const POLL_INTERVAL_MS = {
  /** The reserve's totals, holdings and draws: figures one or two rounds read whole. */
  brisk: 10_000,
  /** Whether DFiUSD can be minted and its pool price: several reads that follow from one another at one block. */
  steady: 15_000,
  /** What the savings funds are called and how much they may borrow. */
  unhurried: 20_000,
  /** What takes a search through the chain's logs: who runs DFiUSD, scheduled changes and the protocol's activity. */
  background: 30_000,
} as const;

/** The oldest a reserve figure may be and still be called live: three rounds, so one slow answer is not a gap. */
export const LIVE_FIGURE_MAX_AGE_MS = 3 * POLL_INTERVAL_MS.brisk;
