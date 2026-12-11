/**
 * How often this app re-reads the chain.
 *
 * Every polled contract read takes its cadence from one of the tiers below, so the
 * load this app puts on an RPC node is described in one place rather than spread
 * across twenty query configs free to drift apart. The tiers are named by pace and
 * not by page, because what decides a cadence is how fast the underlying fact moves
 * and how much a round costs, never which screen happens to show it.
 *
 * `VITE_POLL_INTERVAL_MULTIPLIER` scales every tier. It exists for the local testnet,
 * where several apps and a browser all poll one anvil on a laptop that mines nothing
 * between transactions, so the shipped cadence is almost entirely wasted round trips.
 * `.env.development` sets it to 4 and nothing else sets it, so testnet and mainnet
 * builds get the literal numbers below.
 *
 * Plain english: this is one dial that makes the app ask the blockchain for news less
 * often. It is only turned up on a developer's own machine. The real site is
 * unaffected, because the dial is left alone there and its resting position is
 * exactly what the app did before the dial existed.
 */

/**
 * What an absent, malformed or nonsensical multiplier resolves to, which is also the
 * cadence the tiers below are written in.
 *
 * Falling back rather than throwing is deliberate, and so is falling back to 1 rather
 * than to some cautious middle value. Vite substitutes this at build time, so a
 * mainnet bundle that inherited a stray multiplier would poll at the wrong rate
 * forever with nothing on the page saying so. The only safe answer to "this value
 * makes no sense" is the behaviour that shipped before the flag existed.
 */
const DEFAULT_POLL_INTERVAL_MULTIPLIER = 1;

/**
 * The fastest and slowest any tier may come out, whatever the multiplier asks for.
 *
 * A multiplier below 1 is legitimate - a chain someone wants watched more closely
 * than mainnet deserves - but a small enough one turns the 5 second tier into a
 * request every few milliseconds, which is a denial of service aimed at your own
 * node. One second is the floor.
 *
 * The ceiling is the same argument from the other end. TanStack Query reads an
 * interval of 0 as "never refetch", and a multiplier of 100000 is not meaningfully
 * different from that: the page quietly stops updating while still looking live.
 * Five minutes is slow enough to be obviously deliberate and still alive.
 */
const MINIMUM_POLL_INTERVAL_MS = 1_000;
const MAXIMUM_POLL_INTERVAL_MS = 300_000;

/**
 * Reads the multiplier out of its environment string.
 *
 * Exported for its own tests, and kept separate from the tiers so the parse can be
 * exercised across every malformed input without rebuilding the module under a
 * different environment each time.
 */
export const readPollIntervalMultiplier = (raw: string | undefined): number => {
  // Blank is rejected before Number() sees it. Number('') is 0, which the guard below
  // would catch anyway, but only by accident of a rule about rates rather than by
  // anyone deciding what an empty variable means.
  if (raw == null || raw.trim() === '') return DEFAULT_POLL_INTERVAL_MULTIPLIER;

  const parsed = Number(raw);

  // Covers NaN from a junk string, both infinities, and anything at or below zero.
  // Zero is the dangerous one: left to scale, it produces the interval TanStack Query
  // reads as "never refetch", so a typo would freeze every figure on the page.
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_POLL_INTERVAL_MULTIPLIER;

  return parsed;
};

/**
 * A tier's base cadence scaled by the multiplier, in whole milliseconds and inside
 * the bounds above.
 *
 * With the default multiplier this is the identity on every tier, which is the
 * property that makes the flag a refactor rather than a retuning, and which
 * `polling.test.ts` asserts against the literal numbers.
 */
export const scalePollInterval = (baseMs: number, multiplier: number): number =>
  Math.min(
    MAXIMUM_POLL_INTERVAL_MS,
    Math.max(MINIMUM_POLL_INTERVAL_MS, Math.round(baseMs * multiplier))
  );

const pollIntervalMultiplier = readPollIntervalMultiplier(
  import.meta.env.VITE_POLL_INTERVAL_MULTIPLIER
);

/**
 * The cadences, fastest first. A call site picks the tier matching how quickly the
 * fact it reads can change and what a round of it costs, and writes no interval of
 * its own.
 */
export const POLL_INTERVAL_MS = {
  /**
   * Reads gating a button someone is looking at right now: the ERC-20 allowances
   * behind mint and the balances table, where a stale answer offers an approval step
   * that has already been taken.
   */
  fast: scalePollInterval(5_000, pollIntervalMultiplier),
  /**
   * Single-round protocol and wallet figures that are read and displayed - reserve
   * totals, token balances, the swap flow's approval check.
   */
  brisk: scalePollInterval(10_000, pollIntervalMultiplier),
  /**
   * Reads whose every poll costs several dependent batched multicalls: the savings
   * vault surface and the portfolio breakdown behind the reserves ring.
   */
  steady: scalePollInterval(15_000, pollIntervalMultiplier),
  /**
   * Quotes and gas simulations. Each one is an eth_call against a whole transaction
   * rather than a getter, and they are re-quoted on the amount changing anyway, so
   * the poll only covers the case of someone leaving a filled form open.
   */
  unhurried: scalePollInterval(20_000, pollIntervalMultiplier),
  /**
   * Facts that change rarely, or only when someone acts somewhere this app cannot
   * see: the reserve basket's drift from its target, and a legacy balance that moves on
   * another origin.
   */
  background: scalePollInterval(30_000, pollIntervalMultiplier),
} as const;
