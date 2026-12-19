import { type Address, erc20Abi, parseAbi } from 'viem';

import { dollarsText } from './accountFigures';
import { ACCOUNTS, balanceOf, onSnapshot, publicClient, sendAs, USD_PRIME, world } from './chain';
import { expect, test } from './test';
import { giveShares, usdc, worthOf } from './usdPrimeChain';
import { openConnected } from './wallet';

/**
 * The account total where DFiUSD is on the network: the dev server given the chain's DiversiFi deployment record
 * (playwright.config.ts), with USD Prime listed beside it.
 *
 * Intent, in the captain's words: the account block shows "their total diversify portfolio value to value all their
 * diversify holdings", and, on review, the total is "their total account value", starting with "only counting these
 * things that we're tracking": DFiUSD, the savings positions, and (the captain's pick) the stablecoins of DFiUSD's
 * basket in the wallet at a dollar each.
 *
 * Plain version: this checks the total adds up your DFiUSD, your USD Prime and the basket's stablecoins in your
 * wallet, each counted as one dollar per coin.
 */

const basketAbi = parseAbi([
  'function getCurrentAssetParams() view returns ((address assetAddress, uint88 targetAllocationQ88, uint8 decimals)[])',
]);

/** Each coin in DFiUSD's basket now, as the reserve manager names it, with the holder's balance in 18 decimals. */
const basketHeldBy = async (holder: Address) => {
  const basket = await publicClient.readContract({
    address: world().reserveManager,
    abi: basketAbi,
    functionName: 'getCurrentAssetParams',
  });
  return Promise.all(
    basket.map(async ({ assetAddress }) => {
      const [balance, decimals] = await Promise.all([
        balanceOf(assetAddress, holder),
        publicClient.readContract({
          address: assetAddress,
          abi: erc20Abi,
          functionName: 'decimals',
        }),
      ]);
      return {
        address: assetAddress,
        balance,
        decimals,
        in18: balance * 10n ** BigInt(18 - decimals),
      };
    })
  );
};

/** `part` of `whole` as a percent to one decimal, rounded half up, as the page rounds it. */
const percentText = (part: bigint, whole: bigint) => {
  const tenths = ((part * 2000n) / whole + 1n) / 2n;
  return `${tenths / 10n}.${tenths % 10n}%`;
};

test('the total counts DFiUSD, USD Prime and the basket coins in the wallet', async ({ page }) => {
  const { holder, indexToken } = world();
  await onSnapshot(async () => {
    // The world's holder has DFiUSD and basket coins; it is given USD Prime's USDC to buy shares with.
    await sendAs(ACCOUNTS.whitelistedDepositor, {
      address: USD_PRIME.usdc,
      abi: erc20Abi,
      functionName: 'transfer',
      args: [holder, usdc('500')],
    });
    await giveShares(holder, '500');
    const [dfiUsd, shares] = await Promise.all([
      balanceOf(indexToken, holder),
      balanceOf(USD_PRIME.vault, holder),
    ]);
    const usdPrimeWorth = await worthOf(shares);
    const heldCoins = (await basketHeldBy(holder)).filter((coin) => coin.balance > 0n);
    expect(dfiUsd).toBeGreaterThan(0n);
    expect(usdPrimeWorth).toBeGreaterThan(0n);
    expect(heldCoins.length).toBeGreaterThan(0);
    // DFiUSD has 18 decimals, USDC 6 and each coin its own: all in 18 decimals, summed exactly.
    const usdPrimeIn18 = usdPrimeWorth * 10n ** 12n;
    const total18 = heldCoins.reduce((sum, coin) => sum + coin.in18, dfiUsd + usdPrimeIn18);
    const total = dollarsText(total18, 18);

    await openConnected(page, '/', holder);
    const block = page.getByTestId('app-menu').getByTestId('account-block');
    await expect(block.getByTestId('account-block-total')).toHaveText(total);

    await block.click();
    await expect(page.getByTestId('account-total')).toHaveText(total);
    const holdings = page.getByTestId('account-holding');
    await expect(holdings).toHaveCount(2 + heldCoins.length);
    const dfiUsdRow = holdings.and(page.locator('[data-holding="dfiusd"]'));
    const usdPrimeRow = holdings.and(
      page.locator(`[data-holding="${USD_PRIME.vault.toLowerCase()}"]`)
    );
    await expect(dfiUsdRow.getByTestId('account-holding-value')).toHaveText(
      dollarsText(dfiUsd, 18)
    );
    await expect(dfiUsdRow.getByTestId('account-holding-share')).toHaveText(
      percentText(dfiUsd, total18)
    );
    await expect(usdPrimeRow.getByTestId('account-holding-value')).toHaveText(
      dollarsText(usdPrimeWorth, 6)
    );
    await expect(usdPrimeRow.getByTestId('account-holding-share')).toHaveText(
      percentText(usdPrimeIn18, total18)
    );
    for (const coin of heldCoins) {
      const coinRow = holdings.and(page.locator(`[data-holding="${coin.address.toLowerCase()}"]`));
      await expect(coinRow.getByTestId('account-holding-value')).toHaveText(
        dollarsText(coin.balance, coin.decimals)
      );
      await expect(coinRow.getByTestId('account-holding-share')).toHaveText(
        percentText(coin.in18, total18)
      );
    }
  });
});
