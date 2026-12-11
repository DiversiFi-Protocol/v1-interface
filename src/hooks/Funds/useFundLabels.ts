import { useMemo } from 'react';

import { type Address, formatUnits, isAddressEqual } from 'viem';
import { useReadContracts } from 'wagmi';

import { portfolioManagerAbi } from '@/abi/portfolioManager';
import { reserveManagerAbi } from '@/abi/reserveManager';
import { savingsVaultAbi } from '@/abi/savingsVault';
import { RESERVE_MANAGER_ADDRESS } from '@/constants/contracts';
import { FUNDS, type Fund, HAS_SEVERAL_FUNDS } from '@/constants/funds';
import { POLL_INTERVAL_MS } from '@/constants/polling';

import { truncateAddress } from '@/lib/addressUtils';
import { formatNumber } from '@/lib/numbers';

/**
 * How the app names one fund, read from the chain rather than from any deploy file: its share
 * token's name and symbol (the vault is its own share token), the leverage the reserve manager
 * approved it at (`leverageOfQ96(portfolioManager)`), its own draw limit there
 * (`drawLimitBpsOf(portfolioManager)`), and, since contracts 60665741, the fixed borrowing cap its
 * own manager keeps beside that limit (`drawCapScaled()`, which the curator sets and a sentinel may
 * only lower). Each figure is undefined while unread.
 *
 * Two funds may well share a symbol, and then the leverage is what tells them apart, so it is part
 * of every fund's short name.
 *
 * Plain version: a fund is shown by its token's name plus how much it is allowed to borrow, both
 * read from the contracts.
 */
export type FundLabel = {
  fund: Fund;
  name?: string;
  symbol?: string;
  /** The approved leverage as a plain multiple, such as 2 for a fund that may draw 2x its collateral. */
  leverage?: number;
  /** The most the fund may draw, as a fraction of all the reserves (drawn and held), in basis points. */
  drawLimitBps?: number;
  /**
   * The most the fund may have drawn at all, in 18-decimal DFiUSD, whatever the draw limit allows:
   * zero until its curator sets it, so a fund borrows nothing before then.
   */
  drawCapScaled?: bigint;
};

const Q96 = 1n << 96n;

/** A leverage such as 2 as "2.00x". */
export const formatLeverage = (leverage: number) =>
  `${formatNumber({ value: leverage, type: 'number', options: { minimumFractionDigits: 2, maximumFractionDigits: 2 } })}x`;

/**
 * A fund's short name: its share symbol and its approved leverage, such as "sDFiUSD 2.00x". The
 * vault's shortened address stands in for a symbol that has not been read, and the leverage is left
 * off until it has been, rather than guessed.
 */
export const fundShortName = (label: FundLabel | undefined, fund: Fund): string => {
  const symbol = label?.symbol ?? truncateAddress(fund.savingsVault);
  return label?.leverage == null ? symbol : `${symbol} ${formatLeverage(label.leverage)}`;
};

type FundLabels = {
  labels: FundLabel[];
  labelOf: (vault: Address) => FundLabel | undefined;
};

/**
 * Every fund's label, in the order of `FUNDS`, from one multicall polled at the unhurried pace (none
 * of these figures moves without a governance change).
 *
 * Read wherever the app knows a fund, one fund included. The reserve pages and the scheduled-changes
 * notice use it directly, because a lone fund can still be one drawer among several on the reserve
 * manager, and there it is named by its symbol and leverage like any other.
 */
export function useFundLabelsFromChain(): FundLabels {
  const query = useReadContracts({
    contracts: FUNDS.flatMap(
      (fund) =>
        [
          { address: fund.savingsVault, abi: savingsVaultAbi, functionName: 'name' },
          { address: fund.savingsVault, abi: savingsVaultAbi, functionName: 'symbol' },
          {
            address: RESERVE_MANAGER_ADDRESS,
            abi: reserveManagerAbi,
            functionName: 'leverageOfQ96',
            args: [fund.portfolioManager],
          },
          {
            address: RESERVE_MANAGER_ADDRESS,
            abi: reserveManagerAbi,
            functionName: 'drawLimitBpsOf',
            args: [fund.portfolioManager],
          },
          {
            address: fund.portfolioManager,
            abi: portfolioManagerAbi,
            functionName: 'drawCapScaled',
          },
        ] as const
    ),
    query: {
      enabled: FUNDS.length > 0,
      refetchInterval: POLL_INTERVAL_MS.unhurried,
      staleTime: POLL_INTERVAL_MS.unhurried,
      refetchIntervalInBackground: false,
    },
  });

  return useMemo(() => {
    const READS_PER_FUND = 5;
    const read = <T>(fundIndex: number, offset: number): T | undefined => {
      const entry = query.data?.[fundIndex * READS_PER_FUND + offset];
      return entry?.status === 'success' ? (entry.result as T) : undefined;
    };
    const labels = FUNDS.map((fund, index): FundLabel => {
      const leverageQ96 = read<bigint>(index, 2);
      const drawLimitBps = read<bigint>(index, 3);
      return {
        fund,
        name: read<string>(index, 0),
        symbol: read<string>(index, 1),
        leverage:
          leverageQ96 == null || leverageQ96 === 0n
            ? undefined
            : Number(formatUnits((leverageQ96 * 10n ** 18n) / Q96, 18)),
        drawLimitBps: drawLimitBps == null ? undefined : Number(drawLimitBps),
        drawCapScaled: read<bigint>(index, 4),
      };
    });
    return {
      labels,
      labelOf: (vault: Address) =>
        labels.find((label) => isAddressEqual(label.fund.savingsVault, vault)),
    };
  }, [query.data]);
}

const NO_LABELS: FundLabels = { labels: [], labelOf: () => undefined };

/** No labels to read: with one fund there is nothing to tell apart, and every surface says "the savings fund". */
const useNoFundLabels = (): FundLabels => NO_LABELS;

/**
 * Every fund's label where there are several funds, and nothing (no read at all) on a single-fund
 * chain, which names its one fund as it always did. Chosen once when the app loads: the fund list
 * is fixed for the app's lifetime, so every render calls the same hook.
 */
export const useFundLabels: () => FundLabels = HAS_SEVERAL_FUNDS
  ? useFundLabelsFromChain
  : useNoFundLabels;
