import {
  type AllocationSlice,
  decodeAllocationLabel,
  fromAllocations,
  type SliceDetail,
} from '@/design/allocation';
import type { Address, PublicClient, ReadContractReturnType } from 'viem';

import { usdPrimeLensAbi } from '@/abi/usdPrimeLens';
import { BORROWER_NAMES } from '@/constants/borrowers';

import type { BorrowerTotals } from '@/lib/indexer/indexer';

import { describeWait, formatChainMoment, formatYearlyGrowth } from './amounts';
import { STATUS_IMPAIRED, VENUE_SLICE_INDEX, yearlyGrowth } from './projectedRate';

export type LensInvestments = ReadContractReturnType<typeof usdPrimeLensAbi, 'investments'>;
export type LensBorrower = ReadContractReturnType<typeof usdPrimeLensAbi, 'borrowers'>[number];

/** The vault's investments pie and each listed borrower's state, at one block. */
export const readLensInvestments = async (
  client: PublicClient,
  lens: Address,
  blockNumber: bigint
) => {
  const [investments, borrowers] = await Promise.all([
    client.readContract({
      address: lens,
      abi: usdPrimeLensAbi,
      functionName: 'investments',
      blockNumber,
    }),
    readLensBorrowers(client, lens, blockNumber),
  ]);
  return { investments, borrowers };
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
  chainTime,
  formatAsset,
  history,
}: {
  investments: LensInvestments;
  borrowers: readonly LensBorrower[];
  /** The time of the block the lens was read at. */
  chainTime: bigint;
  formatAsset: (units: bigint) => string;
  /** By borrower id; undefined when this build has no indexer, and then no lifetime figure is listed. */
  history:
    | ReadonlyMap<bigint, BorrowerHistory>
    | { unavailable: 'Reading…' | 'Unavailable' }
    | undefined;
}): AllocationSlice[] => {
  const slices = fromAllocations(investments.slices.map((slice) => slice.allocation));
  return slices.map((slice, index) => {
    const { borrowerId, contractRateWad, allocation } = investments.slices[index];
    if (index === 0) return { ...slice, key: CASH_KEY, name: 'Cash', details: [] };
    if (index === VENUE_SLICE_INDEX) {
      // An impaired venue read is 0 in the lens, so a zero beside that mark is a figure it does not have.
      const isImpaired = allocation.status === STATUS_IMPAIRED;
      const isBalanceUnknown = isImpaired && allocation.assets === 0n;
      const isRateUnknown = isImpaired && contractRateWad === 0n;
      return {
        ...slice,
        key: VENUE_KEY,
        name: 'Aave v3',
        rateWad: isRateUnknown ? undefined : slice.rateWad,
        details: [
          {
            label: 'Balance',
            value: isBalanceUnknown ? 'Unknown' : formatAsset(allocation.assets),
          },
          {
            label: 'Supply rate',
            value: isRateUnknown ? 'Unknown' : formatSliceRate(contractRateWad),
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
      details: borrowerDetails({ borrower, chainTime, formatAsset, history }),
    };
  });
};

const borrowerDetails = ({
  borrower: { borrowerId, terms, position, calls, drawRoom, nextDeadline },
  chainTime,
  formatAsset,
  history,
}: {
  borrower: LensBorrower;
  chainTime: bigint;
  formatAsset: (units: bigint) => string;
  history: Parameters<typeof fromUsdPrimeLens>[0]['history'];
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
  return [
    ...live,
    { label: 'Lent', value: formatAsset(totals.lentAssets) },
    { label: 'Repaid', value: formatAsset(totals.repaidAssets) },
    { label: 'Written down', value: formatAsset(totals.writtenDownAssets) },
    {
      label: 'Net earned',
      value: netEarned == null ? 'Unknown' : formatAsset(netEarned),
      tip: 'What it has repaid plus what the vault still counts on it, less what it was lent.',
    },
  ];
};
