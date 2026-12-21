import type { Page } from '@playwright/test';
import { type Address, erc20Abi, parseAbi, parseUnits } from 'viem';

import { dollarsText } from './accountFigures';
import { ACCOUNTS, balanceOf, onSnapshot, publicClient, sendAs, USD_PRIME, world } from './chain';
import { expect, test } from './test';
import { giveShares, onContractRead, usdc, worthOf } from './usdPrimeChain';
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

/** Sends `amount` of one of the world's coins, written in whole coins, from the world's holder to `receiver`. */
const giveCoins = async (receiver: Address, coin: Address, amount: string) => {
  const decimals = await publicClient.readContract({
    address: coin,
    abi: erc20Abi,
    functionName: 'decimals',
  });
  await sendAs(world().holder, {
    address: coin,
    abi: erc20Abi,
    functionName: 'transfer',
    args: [receiver, parseUnits(amount, decimals)],
  });
};

/** What the page lists, from the top down, each holding by its `data-holding`. */
const listedHoldings = (page: Page) =>
  page
    .getByTestId('account-holding')
    .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-holding')));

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

/*
 * Intent of the two tests below, in the captain's words: "sort the holdings from top to bottom in order of greatest to
 * least and don't display anything that has zero value".
 */
test('the holdings run from the greatest value to the least, and one worth nothing has no row', async ({
  page,
}) => {
  const saver = ACCOUNTS.whitelistedDepositor;
  const { indexToken, tokens } = world();
  await onSnapshot(async () => {
    await giveShares(saver, '1000');
    // In the basket's own order these come mUSDC, mUSDT, mDAI, after the vault. The mUSDT would read "$0.00".
    await giveCoins(saver, tokens.mUSDC, '400.25');
    await giveCoins(saver, tokens.mUSDT, '0.009');
    await giveCoins(saver, tokens.mDAI, '2500');
    expect(await balanceOf(indexToken, saver)).toBe(0n);
    const usdPrimeWorth = await worthOf(await balanceOf(USD_PRIME.vault, saver));
    // The coins, 2900.259 dollars, in USD Prime's 6 decimals: what has no row still counts in the total.
    const total = dollarsText(usdPrimeWorth + 2_900_259_000n, 6);

    await openConnected(page, '/account', saver);
    await expect(page.getByTestId('account-total')).toHaveText(total);
    await expect(page.getByTestId('account-holding-value')).toHaveText([
      '$2,500.00',
      dollarsText(usdPrimeWorth, 6),
      '$400.25',
    ]);
    expect(await listedHoldings(page)).toEqual([
      tokens.mDAI.toLowerCase(),
      USD_PRIME.vault.toLowerCase(),
      tokens.mUSDC.toLowerCase(),
    ]);
  });
});

test('a holding that did not read is not taken for zero: it stays, below those with a value', async ({
  page,
}) => {
  const saver = ACCOUNTS.whitelistedDepositor;
  const { tokens } = world();
  await onSnapshot(async () => {
    await giveCoins(saver, tokens.mUSDC, '400.25');
    await giveCoins(saver, tokens.mDAI, '2500');
    await onContractRead(page, USD_PRIME.vault, '0x', (route, id) =>
      route.fulfill({
        json: { jsonrpc: '2.0', id, error: { code: -32000, message: 'refused by the test' } },
      })
    );

    await openConnected(page, '/account', saver);
    await expect(page.getByTestId('account-holding-value')).toHaveText([
      '$2,500.00',
      '$400.25',
      '-',
    ]);
    expect(await listedHoldings(page)).toEqual([
      tokens.mDAI.toLowerCase(),
      tokens.mUSDC.toLowerCase(),
      USD_PRIME.vault.toLowerCase(),
    ]);
    await expect(page.getByTestId('account-total')).toHaveText('-');
  });
});
