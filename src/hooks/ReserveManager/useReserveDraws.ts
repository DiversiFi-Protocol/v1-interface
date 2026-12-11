import { useMemo } from 'react';

import { type Address, type ContractFunctionParameters, formatUnits } from 'viem';
import { useReadContract, useReadContracts } from 'wagmi';

import { reserveManagerAbi } from '@/abi/reserveManager';
import { RESERVE_MANAGER_ADDRESS, RESERVE_MANAGER_IS_V2 } from '@/constants/contracts';
import { findFundByManager, type Fund } from '@/constants/funds';
import { POLL_INTERVAL_MS } from '@/constants/polling';
import { DECIMAL_SCALE } from '@/constants/tokens';

const QUERY_CONFIG = {
  refetchInterval: POLL_INTERVAL_MS.brisk,
  staleTime: POLL_INTERVAL_MS.brisk,
};

/**
 * One account the reserve manager has ever approved to draw, with what it owes now, at
 * DECIMAL_SCALE. `fund` is the savings fund whose portfolio manager it is, or null for any other
 * drawer (an account approved by hand, say), which the app can only name by its address.
 * `approved` is false for a drawer whose approval was revoked; it keeps any draw it still owes.
 */
export type ReserveDrawer = {
  portfolioManager: Address;
  fund: Fund | null;
  drawnScaled: string;
  approved: boolean;
};

/**
 * Who holds the part of the reserves that is not coins in the reserve manager.
 *
 * The reserve manager lends to every approved portfolio manager, and `portfolioDrawnScaled()` is the
 * sum over all of them. It lists every manager it has ever approved
 * (`getEverApprovedPortfolioManagers()`, contracts 30d8ae41): a manager joins on its first approval
 * and is never removed, so a revoked one that still owes a draw stays listed. Each drawer's own draw
 * is `drawnScaledOf(manager)`, so every dollar lent out is attributed to a named drawer: a savings
 * fund this app knows (`FUNDS`) or any other account, by its address. The hero once called the whole
 * sum the savings fund's draw, which overstated the fund's debt by 30 to 54 percent once a second
 * drawer borrowed (fuzz finding T1-01), and until the list existed it could only call what the known
 * funds did not account for "other approved borrowers".
 *
 * Two rounds: the list, then one multicall of the reserve-wide figures, the list's length and each
 * drawer's draw and approval, all from the same block, so they add up to the cent. The length is
 * read again in the second round because the list only grows: an equal length means the same list,
 * and a drawer approved between the two rounds leaves `drawers` undefined until the next poll rather
 * than leaving its draw out.
 *
 * Plain version: the reserve keeps a list of everyone it ever let borrow. This reads that list and
 * how much each one owes, so the page can say who owes what.
 *
 * Undefined on v1 (no draws) and while unread; `drawers` is also undefined while any part of it is
 * unread or the figures do not add up, in which case only the total can be named.
 */
export function useReserveDraws() {
  const listQuery = useReadContract({
    address: RESERVE_MANAGER_ADDRESS,
    abi: reserveManagerAbi,
    functionName: 'getEverApprovedPortfolioManagers',
    query: { ...QUERY_CONFIG, enabled: RESERVE_MANAGER_IS_V2 },
  });
  const managers = listQuery.data;

  /*
   * One list of mixed reads, so wagmi types each answer loosely and each is cast below. The first
   * three are the reserve-wide figures, then two per drawer, in the list's order.
   */
  const drawReads = [
    {
      address: RESERVE_MANAGER_ADDRESS,
      abi: reserveManagerAbi,
      functionName: 'getAvailableReservesScaled',
    },
    {
      address: RESERVE_MANAGER_ADDRESS,
      abi: reserveManagerAbi,
      functionName: 'portfolioDrawnScaled',
    },
    {
      address: RESERVE_MANAGER_ADDRESS,
      abi: reserveManagerAbi,
      functionName: 'getEverApprovedPortfolioManagerCount',
    },
    ...(managers ?? []).flatMap((manager) => [
      {
        address: RESERVE_MANAGER_ADDRESS,
        abi: reserveManagerAbi,
        functionName: 'drawnScaledOf',
        args: [manager],
      },
      {
        address: RESERVE_MANAGER_ADDRESS,
        abi: reserveManagerAbi,
        functionName: 'isApprovedPortfolioManager',
        args: [manager],
      },
    ]),
  ] as readonly ContractFunctionParameters<typeof reserveManagerAbi, 'view'>[];
  const { data, isLoading, isError } = useReadContracts({
    contracts: drawReads,
    query: { ...QUERY_CONFIG, enabled: RESERVE_MANAGER_IS_V2 },
  });

  return useMemo(() => {
    const read = <T>(index: number) => {
      const entry = data?.[index];
      return entry?.status === 'success' ? (entry.result as T) : undefined;
    };
    const available = read<bigint>(0);
    const allDrawn = read<bigint>(1);
    const listLength = read<bigint>(2);
    const scaled = (value: bigint | undefined) =>
      value === undefined ? undefined : formatUnits(value, DECIMAL_SCALE);

    const drawers = (() => {
      // The second round is for this list, from the same block as the figures beside it.
      if (managers == null || listLength == null || BigInt(managers.length) !== listLength)
        return undefined;
      if (data == null || data.length !== 3 + managers.length * 2) return undefined;
      const each = managers.map((manager, index) => ({
        manager,
        drawn: read<bigint>(3 + index * 2),
        approved: read<boolean>(4 + index * 2),
      }));
      if (each.some(({ drawn, approved }) => drawn === undefined || approved === undefined))
        return undefined;
      const listedDrawn = each.reduce((sum, { drawn }) => sum + (drawn ?? 0n), 0n);
      // Only an approved manager can draw and every one is listed, so this holds at one block.
      if (allDrawn === undefined || listedDrawn !== allDrawn) return undefined;
      return each.map(
        ({ manager, drawn, approved }): ReserveDrawer => ({
          portfolioManager: manager,
          fund: findFundByManager(manager),
          drawnScaled: formatUnits(drawn ?? 0n, DECIMAL_SCALE),
          approved: approved ?? false,
        })
      );
    })();

    return {
      availableReservesScaled: scaled(available),
      allDrawnScaled: scaled(allDrawn),
      drawers,
      isLoading: listQuery.isLoading || isLoading,
      isError: listQuery.isError || isError,
    };
  }, [data, managers, isLoading, isError, listQuery.isLoading, listQuery.isError]);
}
