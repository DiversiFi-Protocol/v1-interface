import BigNumber from 'bignumber.js';
import { useAccount } from 'wagmi';

import { LISTED_VAULTS, type VaultEntry } from '@/constants/vaults';

import { useListedVaultSnapshots, type VaultSnapshot } from '@/hooks/Vaults/useVaults';
import { useIndexTokenBalances } from '@/hooks/useIndexTokenBalances';

import { isDollarAsset, vaultHoldingInAssets } from '@/pages/Vaults/vaultFigures';

import { truncateAddress } from '@/lib/addressUtils';

/**
 * One thing the account's total counts: the wallet's balance of one of DiversiFi's index tokens, or its position in one
 * listed vault.
 *
 * `dollars` is the holding's worth in dollars, null where it has no dollar price (it is then left out of the total,
 * which says "at least"), and undefined until it has read. `inUnits` is the holding in its own units, a vault position
 * in the vault's asset, for one shown without a price. `color` is its color in the page's split bar.
 */
export type AccountHolding = {
  id: string;
  name: string;
  color: string;
  dollars: BigNumber | null | undefined;
  inUnits?: { amount: bigint; decimals: number; symbol: string };
  /** The figure is a lower bound: a vault position whose requests did not all read, or one frozen with claims. */
  leavesOut: boolean;
};

/**
 * The total the account block and the Account page show: unread while any holding has not read, so a partial sum is
 * never shown as the whole; `atLeast` when a holding is a lower bound or has no dollar price.
 */
export type AccountTotal = { read: false } | { read: true; dollars: BigNumber; atLeast: boolean };

/** The split bar's colors, given to the holdings before they are sorted, so a color does not follow a place. */
const PRODUCT_COLORS = ['var(--signal)', 'var(--fg)', 'var(--dim)'];

/** Dollars are cut to the cent where they show (`formatDollarsHeld`), so a holding worth less reads "$0.00". */
const LEAST_DOLLARS_LISTED = 0.01;

/** Whether there is some of a holding whose worth is not known, which the total then leaves out. */
const holdsWithoutPrice = (holding: AccountHolding) =>
  holding.dollars === null && (holding.inUnits?.amount ?? 0n) > 0n;

/**
 * Whether a holding has a row on the page: not when it is worth nothing. One that has not read, or that is a lower
 * bound, may be worth something, so it keeps its row at any figure.
 */
const isListed = (holding: AccountHolding) => {
  if (holding.dollars === undefined || holding.leavesOut) return true;
  return holding.dollars === null
    ? holdsWithoutPrice(holding)
    : holding.dollars.gte(LEAST_DOLLARS_LISTED);
};

/** Below every holding with a dollar figure: first those with no dollar price, then those that have not read. */
const placeWithoutDollars = (holding: AccountHolding) =>
  holding.dollars === undefined ? 2 : holding.dollars === null ? 1 : 0;

const byGreatestValue = (first: AccountHolding, second: AccountHolding) =>
  first.dollars != null && second.dollars != null
    ? second.dollars.minus(first.dollars).toNumber()
    : placeWithoutDollars(first) - placeWithoutDollars(second);

/**
 * Whether a vault's position counts in dollars: an asset the app prices at $1 (`isDollarAsset`), or USD Prime, which
 * takes only USDC, so its asset is a dollar even where the network's coin list does not name it (the devnet's mock
 * USDC).
 */
const countsInDollars = (entry: VaultEntry, vault: VaultSnapshot) =>
  entry.kind === 'usd-prime' || isDollarAsset(vault.asset);

const inWholeUnits = (units: bigint, decimals: number) =>
  new BigNumber(units.toString()).shiftedBy(-decimals);

/**
 * What the connected wallet holds in DiversiFi's own products, read live from the chain, and its total in dollars:
 * each index token (`INDEX_TOKENS`) at a dollar a token, and the position in each listed vault, shares in requests
 * included at today's worth (`vaultHoldingInAssets`). Nothing else in the wallet is counted, the coins behind the
 * products included. `holdings` is the page's list, from the greatest value to the least, without what is worth
 * nothing; the total counts every part.
 *
 * Plain version: adds up what you have in DiversiFi: your DFiUSD and your vault positions. If either has not loaded,
 * the total waits instead of showing a smaller number.
 */
export function useAccountHoldings() {
  const { isConnected } = useAccount();
  const indexTokens = useIndexTokenBalances();
  const vaults = useListedVaultSnapshots(LISTED_VAULTS);

  const counted: AccountHolding[] = [
    ...indexTokens.map(({ token, balance }) => ({
      id: token.symbol.toLowerCase(),
      name: token.symbol,
      dollars: balance == null ? undefined : inWholeUnits(balance, token.decimals),
      leavesOut: false,
    })),
    ...vaults.map(({ entry, vault }) => {
      const holding = vaultHoldingInAssets(entry.kind, vault);
      const base = {
        id: entry.address.toLowerCase(),
        name: vault?.name ?? truncateAddress(entry.address),
      };
      if (holding == null || vault == null)
        return { ...base, dollars: undefined, leavesOut: false };
      return {
        ...base,
        inUnits: {
          amount: holding.inAssets,
          decimals: vault.assetDecimals,
          symbol: vault.assetSymbol,
        },
        dollars: countsInDollars(entry, vault)
          ? inWholeUnits(holding.inAssets, vault.assetDecimals)
          : null,
        leavesOut: holding.leavesOut != null,
      };
    }),
  ].map((holding, index) => ({ ...holding, color: PRODUCT_COLORS[index % PRODUCT_COLORS.length] }));
  const holdings = counted.filter(isListed).sort(byGreatestValue);

  const unread = !isConnected || counted.some((holding) => holding.dollars === undefined);
  const total: AccountTotal = unread
    ? { read: false }
    : {
        read: true,
        dollars: counted.reduce(
          (sum, holding) => (holding.dollars == null ? sum : sum.plus(holding.dollars)),
          new BigNumber(0)
        ),
        atLeast: counted.some((holding) => holding.leavesOut || holdsWithoutPrice(holding)),
      };

  return { holdings, total };
}
