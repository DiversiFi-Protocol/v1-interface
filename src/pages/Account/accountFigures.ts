import BigNumber from 'bignumber.js';

import { formatDollarsHeld } from '@/lib/numbers';
import { formatTokenAmount } from '@/lib/vaults/amounts';

import type { AccountTotal } from './useAccountHoldings';

/** The indexer's points ledger keeps a point as `10^18` units. */
const POINT_DECIMALS = 18;

/** The account total as the account block and the Account page say it: "$1,234.56", "at least $1,234.56" or "-". */
export const formatAccountTotal = (total: AccountTotal) =>
  total.read ? `${total.atLeast ? 'at least ' : ''}${formatDollarsHeld(total.dollars)}` : '-';

/** Points to two decimals, rounded down so a figure never reads more than was earned: "2,880.00". */
export const formatPoints = (units: bigint) =>
  formatTokenAmount(new BigNumber(units.toString()).shiftedBy(-POINT_DECIMALS), 2, {
    rounding: 'down',
  });

/** The hour the points ledger is exactly as of, in the reader's time: "Dec 19, 9:00 PM". */
export const formatPointsHour = (asOf: number) =>
  new Date(asOf * 1000).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
