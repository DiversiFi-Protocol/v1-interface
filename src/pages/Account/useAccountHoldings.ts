import { useBasketCoins } from '@/design/useBasketCoins';
import BigNumber from 'bignumber.js';
import { useAccount } from 'wagmi';

import { RESERVE_MANAGER_AVAILABLE } from '@/constants/contracts';
import { BACKED_TOKEN } from '@/constants/tokens';
import { LISTED_VAULTS, type VaultEntry } from '@/constants/vaults';

import { useListedVaultSnapshots, type VaultSnapshot } from '@/hooks/Vaults/useVaults';
import { useAssetBalances } from '@/hooks/useAssetBalances';
import { useWalletCoins } from '@/hooks/useWalletCoins';

import { isDollarAsset, vaultHoldingInAssets } from '@/pages/Vaults/vaultFigures';

import { truncateAddress } from '@/lib/addressUtils';
import { MustBigNumber } from '@/lib/numbers';

/**
 * One thing the account's total counts: the wallet's DFiUSD, its position in one listed vault, or its balance of one
 * of the stablecoins DFiUSD is backed by, of ether or of another coin the chain prices (`WALLET_COINS`).
 *
 * `dollars` is the holding's worth in dollars, null where it has no dollar price now (it is then left out of the total,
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

/** The split bar's colors for DFiUSD and the vault positions; none of these is a basket coin's own. */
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

/** A balance as `useAssetBalances` gives it, in dollars at one to one; undefined until it reads, and where it failed. */
const balanceInDollars = (balance: string | undefined) =>
  balance == null || balance === '' ? undefined : MustBigNumber(balance);

/** Stands in the list for every other coin in the wallet when their one read failed. */
const OTHER_COINS_UNREAD: AccountHolding = {
  id: 'other-coins',
  name: 'Other coins',
  color: 'var(--dim)',
  dollars: undefined,
  leavesOut: false,
};

/**
 * What the connected wallet holds, read live from the chain, and its total in dollars: DFiUSD where the network has
 * it, the position in each listed vault, shares in requests included at today's worth (`vaultHoldingInAssets`), each
 * stablecoin in DFiUSD's basket in the wallet, at a dollar each, and ether and every other coin the chain prices
 * (`useWalletCoins`). `holdings` is the page's list, from the greatest value to the least, without what is worth
 * nothing; the total counts every part.
 *
 * Plain version: adds up what you have: DFiUSD, your savings positions, the stablecoins behind DFiUSD, and your ETH
 * and other well-known coins at today's prices. If any part has not loaded, the total waits instead of showing a
 * smaller number.
 */
export function useAccountHoldings() {
  const { isConnected } = useAccount();
  const { balances } = useAssetBalances();
  const coins = useBasketCoins();
  const vaults = useListedVaultSnapshots(LISTED_VAULTS);
  const walletCoins = useWalletCoins();

  const balanceOf = (address: string) =>
    balances?.find((asset) => asset.address.toLowerCase() === address.toLowerCase())?.balance;
  // On v2 the basket is read from the reserve manager; until it has read, its coins are not known.
  const basketUnread = RESERVE_MANAGER_AVAILABLE && coins == null;
  const coinHoldings = (RESERVE_MANAGER_AVAILABLE ? (coins ?? []) : []).map((coin) => {
    const balance = balanceOf(coin.asset.address);
    const holding: AccountHolding = {
      id: coin.asset.address.toLowerCase(),
      name: coin.t,
      color: coin.color,
      dollars: balanceInDollars(balance),
      leavesOut: false,
    };
    // Until the coins' balances answer they have no row, since most wallets hold only some of them; '' is a failed read.
    return { holding, answered: balance != null };
  });
  const productHoldings: AccountHolding[] = [
    ...(RESERVE_MANAGER_AVAILABLE
      ? [
          {
            id: 'dfiusd',
            name: BACKED_TOKEN.symbol,
            dollars: balanceInDollars(balanceOf(BACKED_TOKEN.address)),
            leavesOut: false,
          },
        ]
      : []),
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
          ? new BigNumber(holding.inAssets.toString()).shiftedBy(-vault.assetDecimals)
          : null,
        leavesOut: holding.leavesOut != null,
      };
    }),
  ].map((holding, index) => ({ ...holding, color: PRODUCT_COLORS[index % PRODUCT_COLORS.length] }));
  const trackedHoldings = [...productHoldings, ...coinHoldings.map(({ holding }) => holding)];
  // The basket and the vault list can come to name a coin that is priced here too; it is counted once, as theirs.
  const trackedIds = new Set(trackedHoldings.map((holding) => holding.id));
  const otherCoinHoldings = (walletCoins.balances ?? [])
    .map(
      ({ coin, units, dollars }): AccountHolding => ({
        id: coin.address?.toLowerCase() ?? coin.symbol.toLowerCase(),
        name: coin.symbol,
        color: coin.color,
        dollars,
        inUnits:
          units == null
            ? undefined
            : { amount: units, decimals: coin.decimals, symbol: coin.symbol },
        leavesOut: false,
      })
    )
    .filter((holding) => !trackedIds.has(holding.id));
  const counted = [...trackedHoldings, ...otherCoinHoldings];
  const holdings = [
    ...productHoldings,
    ...coinHoldings.filter(({ answered }) => answered).map(({ holding }) => holding),
    ...otherCoinHoldings,
    ...(walletCoins.isError ? [OTHER_COINS_UNREAD] : []),
  ]
    .filter(isListed)
    .sort(byGreatestValue);

  const unread =
    !isConnected ||
    basketUnread ||
    walletCoins.balances == null ||
    counted.some((holding) => holding.dollars === undefined);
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
