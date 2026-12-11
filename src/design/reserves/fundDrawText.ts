import type { Fund } from '@/constants/funds';

import type { FundLabel } from '@/hooks/Funds/useFundLabels';
import { fundShortName } from '@/hooks/Funds/useFundLabels';
import type { ReserveDrawer } from '@/hooks/ReserveManager/useReserveDraws';

import { truncateAddress } from '@/lib/addressUtils';
import { MustBigNumber, formatNumber } from '@/lib/numbers';

/**
 * How the reserve pages name one drawer: a savings fund this app knows by its share symbol and
 * approved leverage ("the sDFiUSD 2.00x fund"), read from the chain, and any other account by its
 * address ("the borrower 0x14dC...9955"), since the app knows nothing else about it. A drawer whose
 * approval was revoked says so, because it can no longer draw but still owes what it drew.
 */
export const drawerName = (
  drawer: ReserveDrawer,
  labelOf: (fund: Fund) => FundLabel | undefined
) => {
  const name =
    drawer.fund != null
      ? `the ${fundShortName(labelOf(drawer.fund), drawer.fund)} fund`
      : `the borrower ${truncateAddress(drawer.portfolioManager)}`;
  return drawer.approved ? name : `${name} (no longer approved)`;
};

/** "a", "a and b", "a, b and c". */
export const joinList = (items: string[]) =>
  items.length <= 1
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

const fiat = (value: string) => formatNumber({ value, type: 'fiat' });

/**
 * Every drawer the reserve pages list, in the reserve manager's own order (the order each was first
 * approved in), each with its draw as "$X drawn by <name>": every drawer still approved, a zero draw
 * included, and a revoked one only while it still owes. An approved fund that has paid its draw
 * back to nothing is still one of the funds that can borrow from this reserve, so it is listed at
 * $0.00 rather than left out (fuzz findings A1-16, A2-16, A4-12, L01-1, L02-4); a revoked drawer
 * that owes nothing can no longer draw and has nothing to say. `owing` is how many of them owe
 * something now.
 */
export const drawerParts = ({
  drawers,
  labelOf,
}: {
  drawers: ReserveDrawer[];
  labelOf: (fund: Fund) => FundLabel | undefined;
}): { parts: string[]; names: string[]; owing: number } => {
  const owes = ({ drawnScaled }: ReserveDrawer) => MustBigNumber(drawnScaled).gt(0);
  const listed = drawers.filter((drawer) => drawer.approved || owes(drawer));
  return {
    parts: listed.map(
      (drawer) => `${fiat(drawer.drawnScaled)} drawn by ${drawerName(drawer, labelOf)}`
    ),
    names: listed.map((drawer) => drawerName(drawer, labelOf)),
    owing: listed.filter(owes).length,
  };
};
