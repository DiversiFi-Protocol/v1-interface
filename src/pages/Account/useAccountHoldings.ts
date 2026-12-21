import { useBasketCoins } from '@/design/useBasketCoins';
import BigNumber from 'bignumber.js';
import { useAccount } from 'wagmi';

import { RESERVE_MANAGER_AVAILABLE } from '@/constants/contracts';
import { BACKED_TOKEN } from '@/constants/tokens';
import { LISTED_VAULTS, type VaultEntry } from '@/constants/vaults';

import { useListedVaultSnapshots, type VaultSnapshot } from '@/hooks/Vaults/useVaults';
import { useAssetBalances } from '@/hooks/useAssetBalances';

import { isDollarAsset, vaultHoldingInAssets } from '@/pages/Vaults/vaultFigures';

import { truncateAddress } from '@/lib/addressUtils';
import { MustBigNumber } from '@/lib/numbers';

/**
 * One thing the account's total counts: the wallet's DFiUSD, its position in one listed vault, or its balance of one
 * of the stablecoins DFiUSD is backed by.
 *
 * `dollars` is the holding's worth in dollars, null where its asset has no dollar price here (it is then left out of
 * the total, which says "at least"), and undefined until it has read. `inAssets` is the vault position in the vault's
 * own asset, for a holding shown in its own units. `color` is its color in the page's split bar.
 */
export type AccountHolding = {
  id: string;
  name: string;
  color: string;
  vault?: VaultSnapshot;
  dollars: BigNumber | null | undefined;
  inAssets?: bigint;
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

/**
 * Whether a holding has a row on the page: not when it is worth nothing. One that has not read, or that is a lower
 * bound, may be worth something, so it keeps its row at any figure.
 */
const isListed = (holding: AccountHolding) => {
  if (holding.dollars === undefined || holding.leavesOut) return true;
  return holding.dollars === null
    ? (holding.inAssets ?? 0n) > 0n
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

/**
 * What the connected wallet holds that the app tracks, read live from the chain, and its total in dollars: DFiUSD
 * where the network has it, the position in each listed vault, shares in requests included at today's worth
 * (`vaultHoldingInAssets`), and each stablecoin in DFiUSD's basket in the wallet, at a dollar each. `holdings` is the
 * page's list, from the greatest value to the least, without what is worth nothing; the total counts every part.
 *
 * Plain version: adds up what you have that the app knows about: DFiUSD, your savings positions and the stablecoins
 * behind DFiUSD. If any part has not loaded, the total waits instead of showing a smaller number.
 */
export function useAccountHoldings() {
  const { isConnected } = useAccount();
  const { balances } = useAssetBalances();
  const coins = useBasketCoins();
  const vaults = useListedVaultSnapshots(LISTED_VAULTS);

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
        vault,
      };
      if (holding == null || vault == null)
        return { ...base, dollars: undefined, leavesOut: false };
      return {
        ...base,
        inAssets: holding.inAssets,
        dollars: countsInDollars(entry, vault)
          ? new BigNumber(holding.inAssets.toString()).shiftedBy(-vault.assetDecimals)
          : null,
        leavesOut: holding.leavesOut != null,
      };
    }),
  ].map((holding, index) => ({ ...holding, color: PRODUCT_COLORS[index % PRODUCT_COLORS.length] }));
  const counted = [...productHoldings, ...coinHoldings.map(({ holding }) => holding)];
  const holdings = [
    ...productHoldings,
    ...coinHoldings.filter(({ answered }) => answered).map(({ holding }) => holding),
  ]
    .filter(isListed)
    .sort(byGreatestValue);

  const unread =
    !isConnected || basketUnread || counted.some((holding) => holding.dollars === undefined);
  const total: AccountTotal = unread
    ? { read: false }
    : {
        read: true,
        dollars: counted.reduce(
          (sum, holding) => (holding.dollars == null ? sum : sum.plus(holding.dollars)),
          new BigNumber(0)
        ),
        atLeast: counted.some(
          (holding) =>
            holding.leavesOut || (holding.dollars === null && (holding.inAssets ?? 0n) > 0n)
        ),
      };

  return { holdings, total };
}
