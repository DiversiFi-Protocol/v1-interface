import type { Page } from '@playwright/test';
import { erc20Abi, formatUnits, parseUnits } from 'viem';

import { usdPrimeVaultAbi } from '../src/abi/usdPrimeVault';
import { formatUnitsWithSymbol } from '../src/lib/vaults/amounts';
import { onSnapshot, publicClient, sendAs, USD_PRIME } from './chain';
import { startIndexer } from './indexer';
import { expect, test } from './test';
import {
  asTimelock,
  borrowerPositionOf,
  investPool,
  mineMonthWithPricesAroundItsStart,
  passTime,
  usdc,
  worthOf,
} from './usdPrimeChain';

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
  // The page reads the indexer again every 30 seconds, and marks its figures only once those reads have failed.
  test.setTimeout(240_000);
  await onSnapshot(async () => {
    await investPool();
    // The borrower pays 120 of the 500 back, and 50 more of what it owes is written off. That loss is before the 30
    // days, so it leaves their yearly rate standing.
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
    await sendAs(USD_PRIME.timelock, {
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'writeDown',
      args: [
        USD_PRIME.borrowerId,
        (await borrowerPositionOf(USD_PRIME.borrowerId)).counted - usdc('50'),
      ],
    });
    const { start, head } = await mineMonthWithPricesAroundItsStart();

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
      ((await sharePriceAt(head.number)) / (await sharePriceAt(start.number))) **
        ((365 * DAY_SECONDS) / Number(head.timestamp - start.timestamp)) -
      1;
    const { counted } = await borrowerPositionOf(USD_PRIME.borrowerId);
    const writeDowns = await publicClient.getContractEvents({
      address: vault,
      abi: usdPrimeVaultAbi,
      eventName: 'WrittenDown',
      args: { borrowerId: USD_PRIME.borrowerId },
      fromBlock: 0n,
      strict: true,
    });
    const writtenDown = writeDowns.reduce(
      (sum, { args }) => sum + args.countedBefore - args.countedAfter,
      0n
    );

    const stopIndexer = await startIndexer();
    let isStopped = false;
    try {
      await openBorrower(page);
      const pastRate = page.getByTestId('usd-prime-past-rate');
      const figures = [
        ['Lent', '500.00 USDC'],
        ['Repaid', '120.00 USDC'],
        ['Written down', inUsdc(writtenDown)],
        ['Net earned', inUsdc(usdc('120') + counted - usdc('500'))],
      ] as const;
      const rate = `${(yearly * 100).toFixed(2)}% a year`;
      await expect(pastRate).toContainText(rate);
      await expect(pastRate).not.toContainText('stale');
      for (const [label, value] of figures) await expect(detail(page, label)).toHaveText(value);

      // With the indexer gone, the figures last read stay, marked.
      stopIndexer();
      isStopped = true;
      await expect(pastRate).toContainText('stale', { timeout: 90_000 });
      await expect(pastRate).toContainText(rate);
      for (const [label, value] of figures) {
        await expect(detail(page, label)).toHaveText(`${value}stale`, { timeout: 90_000 });
      }
    } finally {
      if (!isStopped) stopIndexer();
    }
  });
});

// Seen in use: one 12% loss read as "-76.73% a year". The intent is the decision record
// `docs/decisions/2026-12-14-usd-prime-page-warns-savers-before-a-loss.md`.
test('a loss in the indexer’s last 30 days is given as a plain change, never as a yearly rate', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await onSnapshot(async () => {
    const ONE_SHARE = parseUnits('1', 18);
    await investPool();
    // Each of these blocks is the first of its hour, which is the one the indexer samples.
    await passTime(40 * DAY_SECONDS);
    const start = await publicClient.getBlock();
    await passTime(20 * DAY_SECONDS);
    await asTimelock({
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'writeDown',
      args: [
        USD_PRIME.borrowerId,
        (await borrowerPositionOf(USD_PRIME.borrowerId)).counted - usdc('120'),
      ],
    });
    await passTime(10 * DAY_SECONDS);
    const change =
      Number(await worthOf(ONE_SHARE)) / Number(await worthOf(ONE_SHARE, start.number)) - 1;

    const stopIndexer = await startIndexer();
    try {
      await page.goto(vaultPath);
      await page.getByTestId('vault-info-details').getByText('Expand details').click();
      await expect(page.getByTestId('usd-prime-past-rate')).toHaveText(
        `${(change * 100).toFixed(2)}%`
      );
      await expect(page.getByTestId('usd-prime-investments')).toContainText(
        'Not a yearly rate, because it includes a one-time loss.'
      );
    } finally {
      stopIndexer();
    }
  });
});
