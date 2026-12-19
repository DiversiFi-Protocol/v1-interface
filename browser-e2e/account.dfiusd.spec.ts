import { erc20Abi } from 'viem';

import { dollarsText } from './accountFigures';
import { ACCOUNTS, balanceOf, onSnapshot, sendAs, USD_PRIME, world } from './chain';
import { expect, test } from './test';
import { giveShares, usdc, worthOf } from './usdPrimeChain';
import { openConnected } from './wallet';

/**
 * The account total where DFiUSD is on the network: the dev server given the chain's DiversiFi deployment record
 * (playwright.config.ts), with USD Prime listed beside it.
 *
 * Intent, in the captain's words: the account block shows "their total diversify portfolio value to value all their
 * diversify holdings". DFiUSD and a USD Prime position are DiversiFi holdings; the reserve coins a wallet holds are
 * not, so they are listed apart and left out of the total.
 *
 * Plain version: this checks the total adds up your DFiUSD and your USD Prime, and does not add the plain coins in
 * your wallet.
 */

/** `part` of `whole` as a percent to one decimal, rounded half up, as the page rounds it. */
const percentText = (part: bigint, whole: bigint) => {
  const tenths = ((part * 2000n) / whole + 1n) / 2n;
  return `${tenths / 10n}.${tenths % 10n}%`;
};

test('the total counts DFiUSD and USD Prime and leaves the reserve coins out', async ({ page }) => {
  const { holder, indexToken, tokens } = world();
  await onSnapshot(async () => {
    // The world's holder has DFiUSD and reserve coins; it is given USD Prime's USDC to buy shares with.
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
    expect(dfiUsd).toBeGreaterThan(0n);
    expect(usdPrimeWorth).toBeGreaterThan(0n);
    // DFiUSD has 18 decimals and USDC 6: both in 18 decimals, summed exactly.
    const usdPrimeIn18 = usdPrimeWorth * 10n ** 12n;
    const total18 = dfiUsd + usdPrimeIn18;
    const total = dollarsText(total18, 18);

    await openConnected(page, '/', holder);
    const block = page.getByTestId('app-menu').getByTestId('account-block');
    await expect(block.getByTestId('account-block-total')).toHaveText(total);

    await block.click();
    await expect(page.getByTestId('account-total')).toHaveText(total);
    const holdings = page.getByTestId('account-holding');
    await expect(holdings).toHaveCount(2);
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

    // The holder's reserve coins are listed, apart from the total.
    expect(await balanceOf(tokens.mUSDC, holder)).toBeGreaterThan(0n);
    await expect(page.getByTestId('account-balances')).toBeVisible();
    await expect(page.getByTestId('account-balances')).not.toContainText('DFiUSD');
  });
});
