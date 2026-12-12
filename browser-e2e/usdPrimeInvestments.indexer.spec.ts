import type { Page } from '@playwright/test';
import { erc20Abi, formatUnits } from 'viem';

import { usdPrimeVaultAbi } from '../src/abi/usdPrimeVault';
import { formatUnitsWithSymbol } from '../src/lib/vaults/amounts';
import { ACCOUNTS, onSnapshot, publicClient, sendAs, testClient, USD_PRIME } from './chain';
import { startIndexer } from './indexer';
import { expect, test } from './test';
import { giveShares, investPool, usdc } from './usdPrimeChain';

/**
 * The USD Prime page's history figures in a build that has an indexer: the 30-day rate and what each borrower has
 * been lent, has repaid, has had written down and has earned the vault.
 *
 * The intent is the captain's: "we can use an indexer to determine like the 30 day rate".
 *
 * Plain version: this runs the history service on the test chain and checks the page's history figures against the
 * blockchain.
 */
const vault = USD_PRIME.vault;
const vaultPath = `/vaults/${vault}`;
const BORROWER = 'DEVNET-BORROWER';
const DAY_SECONDS = 86_400;

const inUsdc = (units: bigint) => formatUnitsWithSymbol(units, 6, 'USDC');

const detail = (page: Page, label: string) =>
  page.getByTestId('usd-prime-pie-details').locator(`[data-detail="${label}"] dd`);

const openBorrower = async (page: Page) => {
  await page.goto(vaultPath);
  await page.getByTestId('vault-info-details').getByText('Expand details').click();
  await page
    .getByTestId('usd-prime-pie')
    .locator(`li[data-slice="${BORROWER}"]`)
    .getByRole('button')
    .click();
};

test('while the indexer cannot be reached, the pie stands and history reads unavailable', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    await openBorrower(page);
    await expect(detail(page, 'Owed')).toContainText('USDC');
    await expect(page.getByTestId('usd-prime-past-rate')).toContainText('Unavailable');
    await expect(detail(page, 'Lifetime figures')).toHaveText('Unavailable');
    await expect(detail(page, 'Lent')).toHaveCount(0);
  });
});

test('the 30-day rate and a borrower’s lifetime figures are the indexer’s record of the chain', async ({
  page,
}) => {
  await onSnapshot(async () => {
    // Twenty days with the money idle, so the last month's rate differs from the rate since launch.
    await giveShares(ACCOUNTS.whitelistedDepositor, '100');
    await testClient.increaseTime({ seconds: 20 * DAY_SECONDS });
    await investPool();
    // The borrower pays 120 of the 500 back, and 50 more of what it owes is written off.
    await sendAs(USD_PRIME.borrowerReceiver, {
      address: USD_PRIME.usdc,
      abi: erc20Abi,
      functionName: 'approve',
      args: [vault, usdc('120')],
    });
    await sendAs(USD_PRIME.borrowerReceiver, {
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'repay',
      args: [USD_PRIME.borrowerId, usdc('120')],
    });
    const position = () =>
      publicClient.readContract({
        address: vault,
        abi: usdPrimeVaultAbi,
        functionName: 'borrowerPosition',
        args: [USD_PRIME.borrowerId],
      });
    await sendAs(USD_PRIME.timelock, {
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'writeDown',
      args: [USD_PRIME.borrowerId, (await position()).counted - usdc('50')],
    });
    await testClient.increaseTime({ seconds: 5 * DAY_SECONDS });
    await testClient.mine({ blocks: 1 });
    const monthStart = await publicClient.getBlock();
    await testClient.increaseTime({ seconds: 35 * DAY_SECONDS });
    await testClient.mine({ blocks: 1 });
    const head = await publicClient.getBlock();

    const sharePriceAt = async (blockNumber: bigint) =>
      Number(
        formatUnits(
          await publicClient.readContract({
            address: vault,
            abi: usdPrimeVaultAbi,
            functionName: 'convertToAssets',
            args: [10n ** 18n],
            blockNumber,
          }),
          6
        )
      );
    // The indexer's readers count a 365-day year.
    const yearly =
      ((await sharePriceAt(head.number)) / (await sharePriceAt(monthStart.number))) **
        ((365 * DAY_SECONDS) / Number(head.timestamp - monthStart.timestamp)) -
      1;
    const { counted } = await position();

    const stopIndexer = await startIndexer();
    try {
      await openBorrower(page);
      await expect(page.getByTestId('usd-prime-past-rate')).toContainText(
        `${(yearly * 100).toFixed(2)}% a year`
      );
      await expect(detail(page, 'Lent')).toHaveText('500.00 USDC');
      await expect(detail(page, 'Repaid')).toHaveText('120.00 USDC');
      await expect(detail(page, 'Written down')).toHaveText('50.00 USDC');
      await expect(detail(page, 'Net earned')).toHaveText(
        inUsdc(usdc('120') + counted - usdc('500'))
      );
    } finally {
      stopIndexer();
    }
  });
});
