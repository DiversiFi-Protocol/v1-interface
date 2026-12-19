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
 * One thing the wallet holds in DiversiFi: its DFiUSD, or its position in one listed vault.
 *
 * `dollars` is the holding's worth in dollars, null where its asset has no dollar price here (it is then left out of
 * the total, which says "at least"), and undefined until it has read. `inAssets` is the vault position in the vault's
 * own asset, for a holding shown in its own units.
 */
export type AccountHolding = {
  id: string;
  name: string;
  entry?: VaultEntry;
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

/**
 * Whether a vault's position counts in dollars: an asset the app prices at $1 (`isDollarAsset`), or USD Prime, which
 * takes only USDC, so its asset is a dollar even where the network's coin list does not name it (the devnet's mock
 * USDC).
 */
const countsInDollars = (entry: VaultEntry, vault: VaultSnapshot) =>
  entry.kind === 'usd-prime' || isDollarAsset(vault.asset);

/**
 * Everything the connected wallet holds in DiversiFi, read live from the chain, and its total in dollars: DFiUSD where
 * the network has it, and the position in each listed vault, shares in requests included at today's worth
 * (`vaultHoldingInAssets`). Reserve coins in the wallet are not DiversiFi holdings and are not counted.
 *
 * Plain version: adds up what you have in DiversiFi. If any part has not loaded, the total waits instead of showing
 * a smaller number.
 */
export function useAccountHoldings() {
  const { isConnected } = useAccount();
  const { balances } = useAssetBalances();
  const vaults = useListedVaultSnapshots(LISTED_VAULTS);

  const dfiUsdBalance = balances?.find(
    (asset) => asset.address.toLowerCase() === BACKED_TOKEN.address.toLowerCase()
  )?.balance;
  const holdings: AccountHolding[] = [
    ...(RESERVE_MANAGER_AVAILABLE
      ? [
          {
            id: 'dfiusd',
            name: BACKED_TOKEN.symbol,
            // An empty balance is a read that failed.
            dollars:
              dfiUsdBalance == null || dfiUsdBalance === ''
                ? undefined
                : MustBigNumber(dfiUsdBalance),
            leavesOut: false,
          },
        ]
      : []),
    ...vaults.map(({ entry, vault }): AccountHolding => {
      const holding = vaultHoldingInAssets(entry.kind, vault);
      const base = {
        id: entry.address.toLowerCase(),
        name: vault?.name ?? truncateAddress(entry.address),
        entry,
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
  ];

  const unread = !isConnected || holdings.some((holding) => holding.dollars === undefined);
  const total: AccountTotal = unread
    ? { read: false }
    : {
        read: true,
        dollars: holdings.reduce(
          (sum, holding) => (holding.dollars == null ? sum : sum.plus(holding.dollars)),
          new BigNumber(0)
        ),
        atLeast: holdings.some(
          (holding) =>
            holding.leavesOut || (holding.dollars === null && (holding.inAssets ?? 0n) > 0n)
        ),
      };

  return { holdings, total };
}
