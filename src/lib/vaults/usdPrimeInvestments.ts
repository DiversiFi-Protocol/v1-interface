import {
  type AllocationSlice,
  decodeAllocationLabel,
  fromAllocations,
  type SliceDetail,
} from '@/design/allocation';
import {
  type Address,
  type Hex,
  parseAbi,
  type PublicClient,
  type ReadContractReturnType,
} from 'viem';

import { usdPrimeLensAbi } from '@/abi/usdPrimeLens';
import { usdPrimeVaultAbi } from '@/abi/usdPrimeVault';
import { BORROWER_NAMES } from '@/constants/borrowers';

import type { BorrowerTotals } from '@/lib/indexer/indexer';

import { describeWait, formatChainMoment, formatRatePercent, formatYearlyGrowth } from './amounts';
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
export type VenueReads = { isBalanceKnown: boolean; isRateKnown: boolean };

/**
 * Which of Aave's two figures are known. The lens reports one it could not read as 0 and marks the slice impaired
 * for either, so a figure it gives is one it read, and a 0 beside that mark is real only if the venue answers 0
 * when asked directly.
 */
export const readVenueReads = async (
  client: PublicClient,
  vault: Address,
  investments: LensInvestments,
  blockNumber: bigint
): Promise<VenueReads> => {
  const { allocation, contractRateWad } = investments.slices[VENUE_SLICE_INDEX];
  const isKnown = async (lensFigure: bigint, functionName: 'balance' | 'supplyRate') => {
    if (lensFigure !== 0n || allocation.status !== STATUS_IMPAIRED) return true;
    try {
      const venue = await client.readContract({
        address: vault,
        abi: usdPrimeVaultAbi,
        functionName: 'venue',
        blockNumber,
      });
      const answer = await client.readContract({
        address: venue,
        abi: venueAbi,
        functionName,
        blockNumber,
      });
      return answer === 0n;
    } catch {
      return false;
    }
  };
  const [isBalanceKnown, isRateKnown] = await Promise.all([
    isKnown(allocation.assets, 'balance'),
    isKnown(contractRateWad, 'supplyRate'),
  ]);
  return { isBalanceKnown, isRateKnown };
};

export const readLensBorrowers = (client: PublicClient, lens: Address, blockNumber: bigint) =>
  client.readContract({
    address: lens,
    abi: usdPrimeLensAbi,
    functionName: 'borrowers',
    blockNumber,
  });

/** What a slice earns now, as the pie says it. */
const formatSliceRate = (rateWad: bigint | undefined) =>
  rateWad == null ? 'Unknown' : formatYearlyGrowth(yearlyGrowth(rateWad));

/**
 * What a slice's row says it earns now. The lens reads a borrower's rate as 0 while any of its calls is late, because
 * the vault then stops counting interest on the loan; the row says the interest is paused, not that the loan was made
 * at 0.00%.
 */
export const formatSliceRowRate = (slice: AllocationSlice) =>
  slice.status === 'late' ? 'paused' : formatSliceRate(slice.rateWad);

/**
 * A loan's rate as its terms state it: the rate the vault compounds every second, not the growth that comes to over a
 * year, which the pie's rows show ("10.00% a year" grows 10.52% in a year).
 */
const formatTermsRate = (rateWad: bigint) => formatYearlyGrowth(Number(rateWad) / 1e18);

const compoundingNote = (rateWad: bigint) =>
  `Interest is added every second, so over a full year it comes to ${formatRatePercent(yearlyGrowth(rateWad))}.`;

/**
 * The indexer's totals for one borrower, with what the pool counted on it at the block they run through, so that what
 * it has earned the pool is worked from figures of one moment. `counted` is undefined where that block could not be
 * read.
 */
export type BorrowerHistory = BorrowerTotals & { counted: bigint | undefined };

const CASH_KEY = 'cash';
/** The pie's slice of money supplied to Aave, which is also the one its details open on. */
export const VENUE_KEY = 'venue';

/** A borrower as the page names it, from the label its terms carry: one with no accepted terms yet has none. */
export const borrowerName = (borrowerId: bigint, termsLabel: Hex) => {
  const label = decodeAllocationLabel(termsLabel);
  return label === '' ? `Borrower ${borrowerId}` : (BORROWER_NAMES[label] ?? label);
};

const SECONDS_PER_DAY = 86_400n;
export const describePeriod = (seconds: bigint) => {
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
      const { isBalanceKnown, isRateKnown } = venueReads;
      return {
        ...slice,
        key: VENUE_KEY,
        name: 'Aave v3',
        amount: isBalanceKnown ? slice.amount : undefined,
        share: isBalanceKnown ? slice.share : undefined,
        rateWad: isRateKnown ? slice.rateWad : undefined,
        details: [
          {
            label: 'Balance',
            value: isBalanceKnown ? formatAsset(allocation.assets) : 'Unknown',
          },
          {
            label: 'Supply rate',
            value: isRateKnown ? formatSliceRate(contractRateWad) : 'Unknown',
            tip: 'What Aave pays on supplied money now. It moves with Aave’s market.',
          },
        ],
      };
    }
    const borrower = borrowers.find((candidate) => candidate.borrowerId === borrowerId);
    const name = borrowerName(borrowerId, allocation.label);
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
    {
      label: 'Late part',
      value: formatAsset(position.lateOwed),
      tip: 'Owed on repayments not made by their deadline. While any is unpaid, the vault counts no interest on this loan, so the share price does not grow from it. The borrower still owes that interest.',
    },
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
    {
      label: 'Agreed rate',
      value: formatTermsRate(terms.rateWad),
      tip: compoundingNote(terms.rateWad),
    },
    {
      label: 'Penalty rate',
      value: formatTermsRate(terms.penaltyRateWad),
      tip: `Charged on the late part instead of the agreed rate. ${compoundingNote(terms.penaltyRateWad)}`,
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
