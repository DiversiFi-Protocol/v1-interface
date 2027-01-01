import type { Page } from '@playwright/test';
import { formatUnits, numberToHex, parseUnits } from 'viem';

import { usdPrimeVaultAbi } from '../src/abi/usdPrimeVault';
import { formatUnitsWithSymbol } from '../src/lib/vaults/amounts';
import { ACCOUNTS, onSnapshot, publicClient, RPC_URL, sendAs, USD_PRIME } from './chain';
import { expectNotes, serviceBehind, watchNotes } from './failedReads';
import { startIndexer } from './indexer';
import { INDEXER_PORT } from './servers';
import { expect, test } from './test';
import {
  asTimelock,
  borrowerPositionOf,
  investPool,
  mineMonthWithPricesAroundItsStart,
  passTime,
  repay,
  usdc,
  worthOf,
} from './usdPrimeChain';

/**
 * The USD Prime page's history figures in a build that has an indexer: the 30-day rate and what each borrower has
 * been lent, has repaid, has had written down and has earned the vault.
 *
 * Intent: the 30-day rate and the borrowers' histories come from an indexer.
 *
 * Plain version: this runs the history service on the test chain and checks the page's history figures against the
 * blockchain.
 */
const vault = USD_PRIME.vault;
const vaultPath = `/vaults/${vault}`;
const BORROWER = 'DEVNET-BORROWER';
const DAY_SECONDS = 86_400;

/** Where the app of this project is told its indexer is. */
const INDEXER_URL = `http://127.0.0.1:${INDEXER_PORT}`;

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

// Intent: a note that something did not load stays up until a read answers, rather than going each time the page asks
// again.
test('while the indexer cannot be reached, the pie stands and history reads unavailable, also while it is asked again', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    const indexer = await serviceBehind(page, { url: INDEXER_URL });
    indexer.refuse();
    await page.clock.install();
    await openBorrower(page);
    await expect(detail(page, 'Owed')).toContainText('USDC');
    const notes = {
      '[data-testid="usd-prime-past-rate"]': 'Unavailable',
      '[data-testid="usd-prime-pie-details"] [data-detail="Lifetime figures"] dd': 'Unavailable',
    };
    await expectNotes(page, notes);
    await expect(detail(page, 'Lent')).toHaveCount(0);

    indexer.hold();
    const replacedNotes = await watchNotes(page, notes);
    await page.clock.fastForward('00:30');
    await indexer.isAsked();
    await page.clock.runFor(1000);
    expect(await replacedNotes()).toEqual({});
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
    await repay(USD_PRIME.borrowerReceiver, USD_PRIME.borrowerId, usdc('120'));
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
    // No block near 30 days back, so the window runs from the one 33 days back.
    await passTime(23 * DAY_SECONDS);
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
      const investments = page.getByTestId('usd-prime-investments');
      await expect(investments).toContainText(
        'Over the last 33 days. Not a yearly rate, because it includes a one-time loss.'
      );
      await expect(investments.getByRole('term').filter({ hasText: '-day' })).toContainText(
        '33-day change'
      );
    } finally {
      stopIndexer();
    }
  });
});

/**
 * Makes the page's node answer as one that has seen no block after `head`, as a node behind the indexer's does, until
 * the function it gives back is called.
 */
const holdNodeAt = async (page: Page, head: bigint) => {
  let isHeld = true;
  await page.route(
    (url) => url.origin === new URL(RPC_URL).origin,
    (route) => {
      const message = route.request().postDataJSON() as { method: string; params: unknown[] };
      return isHeld && message.method === 'eth_getBlockByNumber' && message.params[0] === 'latest'
        ? route.fallback({
            postData: JSON.stringify({ ...message, params: [numberToHex(head), false] }),
          })
        : route.fallback();
    }
  );
  return () => {
    isHeld = false;
  };
};

// The same decision record: a yearly rate is given only for a window the page has checked to its end.
test('a price newer than the events the page has read is given as a plain change, and stays one once they show money paid back after a loss', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await onSnapshot(async () => {
    const ONE_SHARE = parseUnits('1', 18);
    const borrower = USD_PRIME.borrowerId;
    const countedNow = async () => (await borrowerPositionOf(borrower)).counted;
    await investPool();
    await asTimelock({
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'writeDown',
      args: [borrower, (await countedNow()) - usdc('120')],
    });
    await passTime(5 * DAY_SECONDS);
    const start = await publicClient.getBlock();
    await passTime(33 * DAY_SECONDS);
    const seenByPage = await publicClient.getBlockNumber();
    // Money back after the loss, which only the indexer has seen.
    await repay(ACCOUNTS.whitelistedDepositor, borrower, (await countedNow()) + usdc('70'));
    await passTime(3_600);
    const change =
      Number(await worthOf(ONE_SHARE)) / Number(await worthOf(ONE_SHARE, start.number)) - 1;
    expect(change).toBeGreaterThan(0.05);

    const stopIndexer = await startIndexer();
    try {
      const letNodeCatchUp = await holdNodeAt(page, seenByPage);
      await page.goto(vaultPath);
      await page.getByTestId('vault-info-details').getByText('Expand details').click();
      const pastRate = page.getByTestId('usd-prime-past-rate');
      const investments = page.getByTestId('usd-prime-investments');
      const plainChange = `+${(change * 100).toFixed(2)}%`;
      await expect(pastRate).toHaveText(plainChange);
      await expect(investments).toContainText(
        'Not a yearly rate, because it has not been checked for a one-time loss.'
      );

      letNodeCatchUp();
      await expect(investments).toContainText(
        'Not a yearly rate, because it includes money paid back after a loss.'
      );
      await expect(pastRate).toHaveText(plainChange);
    } finally {
      stopIndexer();
    }
  });
});
