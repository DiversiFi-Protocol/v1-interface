import type { Page } from '@playwright/test';
import { type Address, encodeFunctionData, erc20Abi, type Hex, parseUnits } from 'viem';

import { dollarsText } from './accountFigures';
import { ACCOUNTS, balanceOf, onSnapshot, publicClient, sendAs, USD_PRIME, world } from './chain';
import { expect, test } from './test';
import { giveShares, onContractRead, usdc, worthOf } from './usdPrimeChain';
import { openConnected } from './wallet';

/**
 * The account total where DFiUSD is on the network: the dev server given the chain's DiversiFi deployment record
 * (playwright.config.ts), with USD Prime listed beside it.
 *
 * Intent: Stephen's words of 2026-12-27, that the total counts "only things on our platform", the index tokens and the
 * vault positions, "including the underlying assets" among what is not counted
 * (docs/decisions/2026-12-27-account-total-counts-only-diversifi-products.md).
 *
 * Plain version: this checks the total adds up your DFiUSD and your USD Prime, and nothing else in your wallet.
 */

/** Sends `amount` of one of the world's coins, DFiUSD included, in whole coins from the world's holder to `receiver`. */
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

/** Has the chain refuse the page's reads of `contract` whose data starts with `readData`, every read by default. */
const refuseReads = (page: Page, contract: Address, readData: Hex = '0x') =>
  onContractRead(page, contract, readData, (route, id) =>
    route.fulfill({
      json: { jsonrpc: '2.0', id, error: { code: -32000, message: 'refused by the test' } },
    })
  );

const blockTotal = (page: Page) =>
  page.getByTestId('app-menu').getByTestId('account-block').getByTestId('account-block-total');

/** `part` of `whole` as a percent to one decimal, rounded half up, as the page rounds it. */
const percentText = (part: bigint, whole: bigint) => {
  const tenths = ((part * 2000n) / whole + 1n) / 2n;
  return `${tenths / 10n}.${tenths % 10n}%`;
};

test('the total counts DFiUSD and USD Prime, and no other coin in the wallet', async ({ page }) => {
  const { holder, indexToken, tokens } = world();
  await onSnapshot(async () => {
    // The world's holder has DFiUSD and basket coins; it is given USD Prime's USDC, some of it to buy shares with.
    await sendAs(ACCOUNTS.whitelistedDepositor, {
      address: USD_PRIME.usdc,
      abi: erc20Abi,
      functionName: 'transfer',
      args: [holder, usdc('800')],
    });
    await giveShares(holder, '500');
    expect(await balanceOf(USD_PRIME.usdc, holder)).toBeGreaterThan(0n);
    expect(await balanceOf(tokens.mUSDC, holder)).toBeGreaterThan(0n);
    expect(await publicClient.getBalance({ address: holder })).toBeGreaterThan(0n);

    const dfiUsd = await balanceOf(indexToken, holder);
    const usdPrimeWorth = await worthOf(await balanceOf(USD_PRIME.vault, holder));
    // DFiUSD has 18 decimals and USDC 6: both in 18 decimals, summed exactly.
    const usdPrimeIn18 = usdPrimeWorth * 10n ** 12n;
    const total18 = dfiUsd + usdPrimeIn18;
    const total = dollarsText(total18, 18);

    await openConnected(page, '/', holder);
    await expect(blockTotal(page)).toHaveText(total);

    await page.getByTestId('app-menu').getByTestId('account-block').click();
    await expect(page.getByTestId('account-total')).toHaveText(total);
    const holdings = page.getByTestId('account-holding');
    await expect(holdings).toHaveCount(2);
    for (const { id, value, share } of [
      { id: 'dfiusd', value: dollarsText(dfiUsd, 18), share: percentText(dfiUsd, total18) },
      {
        id: USD_PRIME.vault.toLowerCase(),
        value: dollarsText(usdPrimeWorth, 6),
        share: percentText(usdPrimeIn18, total18),
      },
    ]) {
      const row = holdings.and(page.locator(`[data-holding="${id}"]`));
      await expect(row.getByTestId('account-holding-value')).toHaveText(value);
      await expect(row.getByTestId('account-holding-share')).toHaveText(share);
    }
  });
});

/*
 * Intent of the three tests below: the holdings are listed from the greatest value to the least, none worth nothing is
 * listed, and one that did not read is not taken for nothing
 * (docs/decisions/2026-12-20-account-holdings-greatest-first-without-zeros.md).
 */
test('the holdings run from the greatest value to the least', async ({ page }) => {
  const saver = ACCOUNTS.whitelistedDepositor;
  const { indexToken } = world();
  await onSnapshot(async () => {
    // The app counts DFiUSD first, so only the order of value puts USD Prime above it.
    await giveShares(saver, '1000');
    await giveCoins(saver, indexToken, '400.25');
    const usdPrimeWorth = await worthOf(await balanceOf(USD_PRIME.vault, saver));

    await openConnected(page, '/account', saver);
    await expect(page.getByTestId('account-holding-value')).toHaveText([
      dollarsText(usdPrimeWorth, 6),
      '$400.25',
    ]);
    expect(await listedHoldings(page)).toEqual([USD_PRIME.vault.toLowerCase(), 'dfiusd']);
  });
});

test('a holding worth less than a cent has no row, and still counts', async ({ page }) => {
  const saver = ACCOUNTS.whitelistedDepositor;
  const { indexToken } = world();
  await onSnapshot(async () => {
    // Half a cent over, so USD Prime's worth is not a whole number of cents.
    await giveShares(saver, '1000.005');
    // What takes USD Prime's worth to the next whole cent, so the total shows that it was counted.
    const usdPrimeWorth = await worthOf(await balanceOf(USD_PRIME.vault, saver));
    const toTheNextCent = 10_000n - (usdPrimeWorth % 10_000n);
    expect(toTheNextCent).toBeLessThan(10_000n);
    await giveCoins(saver, indexToken, `0.${toTheNextCent.toString().padStart(6, '0')}`);

    await openConnected(page, '/account', saver);
    await expect(page.getByTestId('account-total')).toHaveText(
      dollarsText(usdPrimeWorth + toTheNextCent, 6)
    );
    await expect(page.getByTestId('account-holding-value')).toHaveText([
      dollarsText(usdPrimeWorth, 6),
    ]);
    expect(await listedHoldings(page)).toEqual([USD_PRIME.vault.toLowerCase()]);
  });
});

test('a holding that did not read is not taken for zero: it stays, below those with a value', async ({
  page,
}) => {
  const saver = ACCOUNTS.whitelistedDepositor;
  await onSnapshot(async () => {
    await giveCoins(saver, world().indexToken, '400.25');
    await refuseReads(page, USD_PRIME.vault);

    await openConnected(page, '/account', saver);
    await expect(page.getByTestId('account-holding-value')).toHaveText(['$400.25', '-']);
    expect(await listedHoldings(page)).toEqual(['dfiusd', USD_PRIME.vault.toLowerCase()]);
    await expect(page.getByTestId('account-total')).toHaveText('-');
  });
});

// Intent: "Keep the dash until every counted part has read", from the plan Stephen approved on 2026-12-27.
test('the total waits for DFiUSD, and not for the coins behind it', async ({ page }) => {
  const saver = ACCOUNTS.whitelistedDepositor;
  const { indexToken, reserveManager, tokens } = world();
  await onSnapshot(async () => {
    await giveShares(saver, '1000');
    await giveCoins(saver, indexToken, '400.25');
    const usdPrimeWorth = await worthOf(await balanceOf(USD_PRIME.vault, saver));
    const usdPrime = dollarsText(usdPrimeWorth, 6);
    const total = dollarsText(usdPrimeWorth + usdc('400.25'), 6);

    await refuseReads(page, reserveManager);
    await refuseReads(page, tokens.mUSDC);
    await openConnected(page, '/account', saver);
    await expect(page.getByTestId('account-total')).toHaveText(total);
    await expect(blockTotal(page)).toHaveText(total);

    const saverDfiUsd = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'balanceOf',
      args: [saver],
    });
    await refuseReads(page, indexToken, saverDfiUsd);
    await expect(page.getByTestId('account-holding-value')).toHaveText([usdPrime, '-']);
    await expect(page.getByTestId('account-total')).toHaveText('-');
    await expect(blockTotal(page)).toHaveText('-');
  });
});
