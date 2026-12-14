import { formatUnits } from 'viem';

import type { PricePoint, SharePriceAnswer } from './indexer';

/**
 * A vault's past rate from the indexer's share price series, with the window rule of the indexer's other readers: the
 * last 30 days once there are 30 days of prices, since the first price from 7 days to 30, each as yearly growth, and
 * nothing under 7 days, where one event would compound into a rate far from anything the vault earns.
 *
 * Plain version: how much one share's value went up or down over about the last month, scaled up to a year.
 */

const DAY_SECONDS = 86_400;
const YEAR_SECONDS = 365 * DAY_SECONDS;
const PAST_RATE_WINDOW_SECONDS = 30 * DAY_SECONDS;
const SHORTEST_PAST_RATE_SECONDS = 7 * DAY_SECONDS;

export type PastRate =
  | {
      status: 'measured';
      yearlyRate: number;
      windowSeconds: number;
      /** The price at the window's end over the price at its start, and the blocks those were sampled at. */
      growth: number;
      fromBlock: bigint;
      toBlock: bigint;
    }
  | { status: 'too-new'; historySeconds: number }
  /** No price at one end of the window. */
  | { status: 'unpriced' };

export const pastRateOf = ({ assetDecimals, start, hourly, daily }: SharePriceAnswer): PastRate => {
  if (assetDecimals == null || start == null) return { status: 'unpriced' };
  // The series' start is kept apart from the samples: a day's close replaces that day's earlier ones, and the hourly
  // window keeps only the last 31 days.
  const first: PricePoint = [start.timestamp, start.blockNumber, start.price];
  const samples = [first, ...[...daily, ...hourly].filter(([time]) => time > start.timestamp)];
  // At one time, a sample with no price wins: the vault had none then.
  const newestOf = (points: PricePoint[]) =>
    points.reduce((newest, point) =>
      point[0] > newest[0] || (point[0] === newest[0] && point[2] == null) ? point : newest
    );
  const latest = newestOf(samples);
  const historySeconds = latest[0] - start.timestamp;
  if (historySeconds < SHORTEST_PAST_RATE_SECONDS) return { status: 'too-new', historySeconds };

  const boundary = latest[0] - PAST_RATE_WINDOW_SECONDS;
  const from =
    start.timestamp > boundary ? first : newestOf(samples.filter(([time]) => time <= boundary));
  const priceOf = (point: PricePoint) =>
    point[2] == null ? 0 : Number(formatUnits(BigInt(point[2]), assetDecimals));
  if (priceOf(from) <= 0 || latest[2] == null) return { status: 'unpriced' };
  const windowSeconds = latest[0] - from[0];
  const growth = priceOf(latest) / priceOf(from);
  return {
    status: 'measured',
    yearlyRate: growth ** (YEAR_SECONDS / windowSeconds) - 1,
    windowSeconds,
    growth,
    fromBlock: BigInt(from[1]),
    toBlock: BigInt(latest[1]),
  };
};
