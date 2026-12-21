/**
 * The USD Prime vault's own conversion, mirrored from dfi-vaults `src/UsdPrimeVault.sol` (`_priceWad`,
 * `_pendingFeeShares` and `convertToAssets`), so the page can say what shares would be worth with less in the pool
 * than it holds now. Every division rounds down, as the vault's `Math.mulDiv` does.
 *
 * Plain version: the vault's own sum for what your shares are worth, worked out for a pool that has lost some money.
 */

const WAD = 10n ** 18n;

/** What the vault prices its shares from, read at one block. */
export type UsdPrimePool = {
  totalAssets: bigint;
  /** The shares minted, without the performance fee's shares not minted yet. */
  totalSupply: bigint;
  /** The share price, as dollars per whole share scaled by 1e18, that the performance fee is measured from. */
  highWaterMark: bigint;
  performanceFeeWad: bigint;
  shareDecimals: number;
  assetDecimals: number;
};

// The vault's VIRTUAL_SHARES: 10 to the share decimals over the asset's.
const virtualShares = ({ shareDecimals, assetDecimals }: UsdPrimePool) =>
  10n ** BigInt(shareDecimals - assetDecimals);

function pendingFeeShares(pool: UsdPrimePool, totalAssets: bigint) {
  // The vault's `priceScale_`, which turns assets over shares into dollars per whole share scaled by 1e18.
  const priceScale = 10n ** BigInt(36 - pool.assetDecimals);
  const shares = pool.totalSupply + virtualShares(pool);
  const price = ((totalAssets + 1n) * priceScale) / shares;
  if (price <= pool.highWaterMark || pool.performanceFeeWad === 0n) return 0n;
  const gain = ((price - pool.highWaterMark) * shares) / priceScale;
  const feeAssets = (gain * pool.performanceFeeWad) / WAD;
  if (feeAssets === 0n || feeAssets > totalAssets) return 0n;
  return (feeAssets * shares) / (totalAssets + 1n - feeAssets);
}

/** What `shares` would be worth, in the asset's units, with `totalAssets` in the pool and the shares there are now. */
export const assetsOfShares = (pool: UsdPrimePool, shares: bigint, totalAssets: bigint) =>
  (shares * (totalAssets + 1n)) /
  (pool.totalSupply + pendingFeeShares(pool, totalAssets) + virtualShares(pool));
