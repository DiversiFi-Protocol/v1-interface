import {
  type AllocationSlice,
  decodeAllocationLabel,
  fromAllocations,
  type SliceDetail,
} from '@/design/allocation';
import { type Address, parseAbi, type PublicClient, type ReadContractReturnType } from 'viem';

import { usdPrimeLensAbi } from '@/abi/usdPrimeLens';
import { usdPrimeVaultAbi } from '@/abi/usdPrimeVault';
import { BORROWER_NAMES } from '@/constants/borrowers';

import type { BorrowerTotals } from '@/lib/indexer/indexer';

import { describeWait, formatChainMoment, formatYearlyGrowth } from './amounts';
import { STATUS_IMPAIRED, VENUE_SLICE_INDEX, yearlyGrowth } from './projectedRate';

export type LensInvestments = ReadContractReturnType<typeof usdPrimeLensAbi, 'investments'>;
export type LensBorrower = ReadContractReturnType<typeof usdPrimeLensAbi, 'borrowers'>[number];

export const readInvestments = (client: PublicClient, lens: Address, blockNumber: bigint) =>
  client.readContract({
    address: lens,
    abi: usdPrimeLensAbi,
    functionName: 'investments',
    blockNumber,
  });

/** `ILiquidityVenue`'s two views, which the lens reads one at a time. */
const venueAbi = parseAbi([
  'function balance() view returns (uint256)',
  'function supplyRate() view returns (uint256)',
]);
/** The lens counts a larger answer as unreadable (dfi-vaults' `docs/reference/usd-prime-lens.md`). */
const LARGEST_VENUE_ANSWER = 2n ** 96n - 1n;

export type VenueReads = { isBalanceRead: boolean; isRateRead: boolean };

/**
 * Which of Aave's two figures the lens could read. It reports an unreadable one as 0 and marks the slice impaired
 * for either, so a zero alone cannot say which; only then is the venue asked directly.
 */
export const readVenueReads = async (
  client: PublicClient,
  vault: Address,
  investments: LensInvestments,
  blockNumber: bigint
): Promise<VenueReads> => {
  if (investments.slices[VENUE_SLICE_INDEX].allocation.status !== STATUS_IMPAIRED) {
    return { isBalanceRead: true, isRateRead: true };
  }
  const venue = await client.readContract({
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'venue',
    blockNumber,
  });
  const isRead = (functionName: 'balance' | 'supplyRate') =>
    client.readContract({ address: venue, abi: venueAbi, functionName, blockNumber }).then(
      (answer) => answer <= LARGEST_VENUE_ANSWER,
      () => false
    );
  const [isBalanceRead, isRateRead] = await Promise.all([isRead('balance'), isRead('supplyRate')]);
  return { isBalanceRead, isRateRead };
};

export const readLensBorrowers = (client: PublicClient, lens: Address, blockNumber: bigint) =>
  client.readContract({
    address: lens,
    abi: usdPrimeLensAbi,
    functionName: 'borrowers',
    blockNumber,
  });

/** What a slice earns now, as the pie says it. */
export const formatSliceRate = (rateWad: bigint | undefined) =>
  rateWad == null ? 'Unknown' : formatYearlyGrowth(yearlyGrowth(rateWad));

/**
 * The indexer's totals for one borrower, with what the pool counted on it at the block they run through, so that what
 * it has earned the pool is worked from figures of one moment. `counted` is undefined where that block could not be
 * read.
 */
export type BorrowerHistory = BorrowerTotals & { counted: bigint | undefined };

const CASH_KEY = 'cash';
/** The pie's slice of money supplied to Aave, which is also the one its details open on. */
export const VENUE_KEY = 'venue';

const SECONDS_PER_DAY = 86_400n;
const describePeriod = (seconds: bigint) => {
  if (seconds % SECONDS_PER_DAY !== 0n) return describeWait(Number(seconds));
  const days = seconds / SECONDS_PER_DAY;
  return `${days} day${days === 1n ? '' : 's'}`;
};

/**
 * The lens's pie as slices of the shared ring: cash, Aave v3, then each borrower, with the figures behind each. While
 * the lens cannot read Aave's balance or rate, what it could not read is said to be unknown, never zero.
 */
export const fromUsdPrimeLens = ({
  investments,
  borrowers,
  venueReads,
  chainTime,
  formatAsset,
  history,
  isHistoryStale,
}: {
  investments: LensInvestments;
  borrowers: readonly LensBorrower[];
  venueReads: VenueReads;
  /** The time of the block the lens was read at. */
  chainTime: bigint;
  formatAsset: (units: bigint) => string;
  /** By borrower id; undefined when this build has no indexer, and then no lifetime figure is listed. */
  history:
    | ReadonlyMap<bigint, BorrowerHistory>
    | { unavailable: 'Reading…' | 'Unavailable' }
    | undefined;
  /** The history is the last one read, and reading it again is failing. */
  isHistoryStale: boolean;
}): AllocationSlice[] => {
  const slices = fromAllocations(investments.slices.map((slice) => slice.allocation));
  return slices.map((slice, index) => {
    const { borrowerId, contractRateWad, allocation } = investments.slices[index];
    if (index === 0) return { ...slice, key: CASH_KEY, name: 'Cash', details: [] };
    if (index === VENUE_SLICE_INDEX) {
      const { isBalanceRead, isRateRead } = venueReads;
      return {
        ...slice,
        key: VENUE_KEY,
        name: 'Aave v3',
        amount: isBalanceRead ? slice.amount : undefined,
        share: isBalanceRead ? slice.share : undefined,
        rateWad: isRateRead ? slice.rateWad : undefined,
        details: [
          {
            label: 'Balance',
            value: isBalanceRead ? formatAsset(allocation.assets) : 'Unknown',
          },
          {
            label: 'Supply rate',
            value: isRateRead ? formatSliceRate(contractRateWad) : 'Unknown',
            tip: 'What Aave pays on supplied money now. It moves with Aave’s market.',
          },
        ],
      };
    }
    const borrower = borrowers.find((candidate) => candidate.borrowerId === borrowerId);
    const label = decodeAllocationLabel(allocation.label);
    // A borrower that has not accepted its terms yet has no label.
    const name = label === '' ? `Borrower ${borrowerId}` : (BORROWER_NAMES[label] ?? label);
    const key = `borrower-${borrowerId}`;
    if (borrower == null) return { ...slice, key, name };
    return {
      ...slice,
      key,
      name,
      status: borrower.position.anyCallLate ? 'late' : slice.status,
      details: borrowerDetails({ borrower, chainTime, formatAsset, history, isHistoryStale }),
    };
  });
};

const borrowerDetails = ({
  borrower: { borrowerId, terms, position, calls, drawRoom, nextDeadline },
  chainTime,
  formatAsset,
  history,
  isHistoryStale,
}: {
  borrower: LensBorrower;
  chainTime: bigint;
  formatAsset: (units: bigint) => string;
  history: Parameters<typeof fromUsdPrimeLens>[0]['history'];
  isHistoryStale: boolean;
}): SliceDetail[] => {
  const live: SliceDetail[] = [
    { label: 'Owed', value: formatAsset(position.owed) },
    { label: 'Late part', value: formatAsset(position.lateOwed) },
    {
      label: 'Open calls',
      value:
        calls.length === 0 ? 'None' : `${calls.length}, ${formatAsset(position.calledOutstanding)}`,
      tip: 'Repayments DiversiFi has asked for that are not fully paid, and the amount still unpaid.',
    },
    {
      label: 'Next deadline',
      value:
        nextDeadline === 0n
          ? 'None'
          : `${formatChainMoment(nextDeadline)}${nextDeadline <= chainTime ? ', passed' : ''}`,
    },
    { label: 'Agreed rate', value: formatSliceRate(terms.rateWad) },
    {
      label: 'Penalty rate',
      value: formatSliceRate(terms.penaltyRateWad),
      tip: 'Charged on the late part instead of the agreed rate.',
    },
    { label: 'Draw room', value: formatAsset(drawRoom) },
    {
      label: 'Notice period',
      value: describePeriod(terms.noticePeriod),
      tip: 'The time from asking for a repayment to its deadline.',
    },
  ];
  if (history == null) return live;
  if ('unavailable' in history) {
    return [...live, { label: 'Lifetime figures', value: history.unavailable }];
  }
  const totals = history.get(borrowerId);
  if (totals == null) return [...live, { label: 'Lifetime figures', value: 'Unavailable' }];
  const netEarned =
    totals.counted == null ? undefined : totals.repaidAssets + totals.counted - totals.lentAssets;
  const lifetime: SliceDetail[] = [
    { label: 'Lent', value: formatAsset(totals.lentAssets) },
    { label: 'Repaid', value: formatAsset(totals.repaidAssets) },
    { label: 'Written down', value: formatAsset(totals.writtenDownAssets) },
    {
      label: 'Net earned',
      value: netEarned == null ? 'Unknown' : formatAsset(netEarned),
      tip: 'What it has repaid plus what the vault still counts on it, less what it was lent.',
    },
  ];
  return [
    ...live,
    ...(isHistoryStale ? lifetime.map((detail) => ({ ...detail, tag: 'stale' })) : lifetime),
  ];
};
