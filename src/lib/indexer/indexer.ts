import { type Address, type Hex, isAddress, isAddressEqual } from 'viem';

import { chain } from '@/constants/chain';
import { envVar } from '@/constants/environment';

/**
 * The history indexer (`DiversiFi-Protocol/dfi-indexer`): an optional read-only API that has already read the chain's
 * history. The app reads three of its answers: for the USD Prime page, the vault's share price series and each
 * borrower's lifetime totals; for the account block and the Account page, the wallet's points. The indexer's
 * `docs/reference/api.md` owns every route. An answer that is not in that shape is refused rather than half-shown.
 *
 * Plain version: a separate server that remembers the chain's past. Without its address the app works as before,
 * without the figures only the past can give.
 */
export const INDEXER_URL = envVar.indexerUrl;
export const HAS_INDEXER = INDEXER_URL != null;

/** `[timestamp, blockNumber, price]`: one whole share's worth in raw units of the asset, or null. */
export type PricePoint = [number, number, string | null];

export type SharePriceAnswer = {
  assetDecimals: number | null;
  /** The first priced sample, which "since launch" measures from; null until there is one. */
  start: { blockNumber: number; timestamp: number; price: string } | null;
  /** One point per hour of the last 31 days, oldest first. */
  hourly: PricePoint[];
  /** Each day's close since the product was first sampled, oldest first. */
  daily: PricePoint[];
};

/** What a borrower has been lent and has paid over its whole life, in raw asset units, through `indexedThrough`. */
export type BorrowerTotals = {
  borrowerId: bigint;
  lentAssets: bigint;
  repaidAssets: bigint;
  writtenDownAssets: bigint;
};

export type BorrowerTotalsAnswer = {
  indexedThrough: { blockNumber: bigint };
  borrowers: BorrowerTotals[];
};

/**
 * A wallet's points from the indexer's points ledger, in units of `10^18` to a point, exactly as of the ledger's newest
 * hour boundary: its total and what it earned in each activity and pool.
 */
export type WalletPoints = {
  /** Unix seconds of the hour boundary the points are as of; null before the ledger has started. */
  asOf: number | null;
  points: bigint;
  accounts: { activity: string; pool: Hex; points: bigint }[];
};

/** An answer, or null where the indexer refuses with `unknownCode`: a vault listed after it started, another chain. */
const fetchIndexer = async (path: string, unknownCode: string, signal?: AbortSignal) => {
  const response = await fetch(`${INDEXER_URL}${path}`, { signal });
  if (response.status === 404) {
    const refusal: unknown = await response.json().catch(() => undefined);
    if (isRecord(refusal) && refusal.error === unknownCode) return null;
  }
  if (!response.ok) throw new Error(`The history indexer refused ${path} (${response.status}).`);
  const answer: unknown = await response.json();
  if (!isRecord(answer) || answer.chainId !== chain.id) throw invalidAnswer(path);
  return answer;
};

const invalidAnswer = (path: string) =>
  new Error(`The history indexer's answer to ${path} is not in the shape it documents.`);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value != null && typeof value === 'object' && !Array.isArray(value);

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

const isAmount = (value: unknown): value is string =>
  typeof value === 'string' && /^(0|[1-9]\d{0,77})$/.test(value);

const isPricePoint = (point: unknown): point is PricePoint =>
  Array.isArray(point) &&
  point.length === 3 &&
  isCount(point[0]) &&
  isCount(point[1]) &&
  (point[2] === null || isAmount(point[2]));

const isStart = (start: unknown) =>
  start === null ||
  (isRecord(start) &&
    isCount(start.blockNumber) &&
    isCount(start.timestamp) &&
    isAmount(start.price));

const isSameAddress = (value: unknown, address: Address) =>
  typeof value === 'string' && isAddress(value) && isAddressEqual(value, address);

export const readSharePrice = async (
  vault: Address,
  signal?: AbortSignal
): Promise<SharePriceAnswer | null> => {
  // Lowercase, as the indexer's one URL per answer is.
  const path = `/v1/share-price/${chain.id}/${vault.toLowerCase()}`;
  const answer = await fetchIndexer(path, 'unknown_product', signal);
  if (answer === null) return null;
  const { assetDecimals, start, hourly, daily } = answer;
  if (
    !isSameAddress(answer.product, vault) ||
    !(assetDecimals === null || isCount(assetDecimals)) ||
    !isStart(start) ||
    !(Array.isArray(hourly) && hourly.every(isPricePoint)) ||
    !(Array.isArray(daily) && daily.every(isPricePoint))
  ) {
    throw invalidAnswer(path);
  }
  return { assetDecimals, start: start as SharePriceAnswer['start'], hourly, daily };
};

export const readBorrowerTotals = async (
  vault: Address,
  signal?: AbortSignal
): Promise<BorrowerTotalsAnswer | null> => {
  const path = `/v1/usd-prime-borrowers/${chain.id}/${vault.toLowerCase()}`;
  const answer = await fetchIndexer(path, 'unknown_vault', signal);
  if (answer === null) return null;
  const { indexedThrough, borrowers } = answer;
  if (
    !isSameAddress(answer.vault, vault) ||
    !(isRecord(indexedThrough) && isCount(indexedThrough.blockNumber)) ||
    !Array.isArray(borrowers)
  ) {
    throw invalidAnswer(path);
  }
  return {
    indexedThrough: { blockNumber: BigInt(indexedThrough.blockNumber) },
    borrowers: borrowers.map((borrower: unknown) => {
      if (
        !isRecord(borrower) ||
        !isAmount(borrower.borrowerId) ||
        !isAmount(borrower.lentAssets) ||
        !isAmount(borrower.repaidAssets) ||
        !isAmount(borrower.writtenDownAssets)
      ) {
        throw invalidAnswer(path);
      }
      return {
        borrowerId: BigInt(borrower.borrowerId),
        lentAssets: BigInt(borrower.lentAssets),
        repaidAssets: BigInt(borrower.repaidAssets),
        writtenDownAssets: BigInt(borrower.writtenDownAssets),
      };
    }),
  };
};

/** An activity's id in the points schedule, as the indexer allows it. */
const isActivityId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,62}$/.test(value);

const isPoolId = (value: unknown): value is Hex =>
  typeof value === 'string' && /^0x[0-9a-fA-F]{64}$/.test(value);

/** Null where the indexer does not serve this chain. */
export const readWalletPoints = async (
  wallet: Address,
  signal?: AbortSignal
): Promise<WalletPoints | null> => {
  const path = `/v1/points/${chain.id}/${wallet.toLowerCase()}`;
  const answer = await fetchIndexer(path, 'unknown_chain', signal);
  if (answer === null) return null;
  const { asOf, points, accounts } = answer;
  if (
    !isSameAddress(answer.wallet, wallet) ||
    !(asOf === null || isCount(asOf)) ||
    !isAmount(points) ||
    !Array.isArray(accounts)
  ) {
    throw invalidAnswer(path);
  }
  return {
    asOf,
    points: BigInt(points),
    accounts: accounts.map((account: unknown) => {
      if (
        !isRecord(account) ||
        !isActivityId(account.activity) ||
        !isPoolId(account.pool) ||
        !isAmount(account.points)
      ) {
        throw invalidAnswer(path);
      }
      return { activity: account.activity, pool: account.pool, points: BigInt(account.points) };
    }),
  };
};
