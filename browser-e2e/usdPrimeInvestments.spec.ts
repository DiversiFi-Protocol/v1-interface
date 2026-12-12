import type { Locator, Page } from '@playwright/test';

import { usdPrimeLensAbi } from '../src/abi/usdPrimeLens';
import { usdPrimeVaultAbi } from '../src/abi/usdPrimeVault';
import { formatChainMoment, formatUnitsWithSymbol } from '../src/lib/vaults/amounts';
import { ACCOUNTS, onSnapshot, publicClient, testClient, USD_PRIME } from './chain';
import { expect, test } from './test';
import {
  asOperator,
  asYearlyRate,
  giveShares,
  investPool,
  lensInvestments,
  usdc,
  VENUE_THAT_REVERTS,
  venueWithNoRate,
} from './usdPrimeChain';

/**
 * The investments pie on the USD Prime page and the 30-day rate beside it, in a build with no indexer.
 *
 * The intent is the captain's: "I want an investment pie chart and the aggregate interest rate across Aave and all
 * the borrowers ... let's put this whole pie chart in the expand details tab".
 *
 * Plain version: this opens Expand details and checks the pie and its figures against the blockchain.
 */
const vault = USD_PRIME.vault;
const vaultPath = `/vaults/${vault}`;
const BORROWER = 'DEVNET-BORROWER';
const DAY_SECONDS = 86_400;

const inUsdc = (units: bigint) => formatUnitsWithSymbol(units, 6, 'USDC');

const lensBorrower = async () => {
  const [borrower] = await publicClient.readContract({
    address: USD_PRIME.lens,
    abi: usdPrimeLensAbi,
    functionName: 'borrowers',
  });
  return borrower;
};

const pie = (page: Page) => page.getByTestId('usd-prime-pie');
const row = (page: Page, name: string) => pie(page).locator(`li[data-slice="${name}"]`);
const column = (page: Page, name: string, which: 'share' | 'amount' | 'rate') =>
  row(page, name).locator(`[data-column="${which}"]`);
const details = (page: Page) => page.getByTestId('usd-prime-pie-details');
const detail = (page: Page, label: string) => details(page).locator(`[data-detail="${label}"] dd`);

const openDetails = async (page: Page) => {
  await page.goto(vaultPath);
  await page.getByTestId('vault-info-details').getByText('Expand details').click();
  await expect(row(page, BORROWER)).toBeVisible();
};

/** Clicks the middle of a slice's arc, which starts at twelve o'clock and runs clockwise. */
const clickSegment = async (ring: Locator, sharesBefore: number, share: number) => {
  const box = await ring.locator('svg').first().boundingBox();
  if (box == null) throw new Error('The ring is not drawn.');
  const angle = 2 * Math.PI * (sharesBefore + share / 2) - Math.PI / 2;
  const radius = box.width * 0.42;
  await ring
    .page()
    .mouse.click(
      box.x + box.width / 2 + radius * Math.cos(angle),
      box.y + box.height / 2 + radius * Math.sin(angle)
    );
};

test('the investments pie is shown inside Expand details, with every place the money is', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    const { slices, totalAssets } = await lensInvestments();
    await page.goto(vaultPath);
    await expect(page.getByTestId('vault-page-tvl')).toContainText('USDC');
    await expect(page.getByTestId('usd-prime-investments')).toHaveCount(0);

    await page.getByTestId('vault-info-details').getByText('Expand details').click();
    await expect(
      page.getByTestId('vault-info-details').getByTestId('usd-prime-investments')
    ).toBeVisible();
    await expect(page.getByTestId('usd-prime-investments')).toHaveCount(1);

    await expect(pie(page).locator('li')).toHaveText([/^Cash/, /^Aave v3/, /^DEVNET-BORROWER/]);
    await expect(page.getByTestId('usd-prime-pie-total')).toHaveText(inUsdc(totalAssets));
    // 100 USDC kept, about 400 supplied to Aave and 500 lent, of about 1,000.
    for (const [index, name, share] of [
      [0, 'Cash', '10.00%'],
      [1, 'Aave v3', '40.00%'],
      [2, BORROWER, '50.00%'],
    ] as const) {
      await expect(column(page, name, 'share')).toHaveText(share);
      await expect(column(page, name, 'amount')).toHaveText(
        inUsdc(slices[index].allocation.assets)
      );
    }
    await expect(column(page, 'Cash', 'rate')).toHaveText('0.00% a year');
    await expect(column(page, 'Aave v3', 'rate')).toHaveText(
      asYearlyRate(slices[1].contractRateWad)
    );
    // The borrower's agreed 10% a year, compounded each second.
    await expect(column(page, BORROWER, 'rate')).toHaveText('10.52% a year');
    await expect(page.getByTestId('usd-prime-investments-partial')).toHaveCount(0);

    await page.getByTestId('vault-info-details').getByText('Hide details').click();
    await expect(page.getByTestId('usd-prime-investments')).toBeHidden();
  });
});

test('a slice of the ring or its row lists that slice’s figures', async ({ page }) => {
  await onSnapshot(async () => {
    await investPool();
    const { slices } = await lensInvestments();
    const { position, drawRoom } = await lensBorrower();
    await openDetails(page);

    await expect(details(page).locator('h3')).toHaveText('Aave v3');
    await expect(detail(page, 'Balance')).toHaveText(inUsdc(slices[1].allocation.assets));
    await expect(detail(page, 'Supply rate')).toHaveText(asYearlyRate(slices[1].contractRateWad));

    await clickSegment(pie(page), 0.5, 0.5);
    await expect(details(page).locator('h3')).toHaveText(BORROWER);
    await expect(row(page, BORROWER).getByRole('button')).toHaveAttribute('aria-pressed', 'true');
    await expect(row(page, 'Aave v3').getByRole('button')).toHaveAttribute('aria-pressed', 'false');
    await expect(detail(page, 'Owed')).toHaveText(inUsdc(position.owed));
    await expect(detail(page, 'Late part')).toHaveText('0.00 USDC');
    await expect(detail(page, 'Open calls')).toHaveText('None');
    await expect(detail(page, 'Next deadline')).toHaveText('None');
    await expect(detail(page, 'Agreed rate')).toHaveText('10.52% a year');
    await expect(detail(page, 'Penalty rate')).toHaveText('16.18% a year');
    await expect(detail(page, 'Draw room')).toHaveText(inUsdc(drawRoom));
    await expect(detail(page, 'Notice period')).toHaveText('7 days');
    // A build with no indexer lists no lifetime figure.
    await expect(detail(page, 'Lent')).toHaveCount(0);

    await row(page, 'Cash').getByRole('button').click();
    await expect(details(page)).toContainText('Nothing more to show.');
    await expect(pie(page).locator('circle[data-slice="Cash"]')).toHaveAttribute(
      'data-selected',
      'true'
    );
  });
});

test('a borrower with a call past its deadline reads late, earning nothing', async ({ page }) => {
  await onSnapshot(async () => {
    await investPool();
    await asOperator({
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'makeCall',
      args: [USD_PRIME.borrowerId, usdc('100')],
    });
    const { nextDeadline, terms } = await lensBorrower();

    await openDetails(page);
    await row(page, BORROWER).getByRole('button').click();
    await expect(row(page, BORROWER)).not.toContainText('late');
    await expect(detail(page, 'Open calls')).toHaveText('1, 100.00 USDC');
    await expect(detail(page, 'Next deadline')).toHaveText(formatChainMoment(nextDeadline));

    await testClient.increaseTime({ seconds: Number(terms.noticePeriod) + 60 });
    await testClient.mine({ blocks: 1 });
    const { position } = await lensBorrower();
    expect(position.lateOwed).toBeGreaterThan(0n);

    await openDetails(page);
    await expect(row(page, BORROWER)).toContainText('late');
    await expect(column(page, BORROWER, 'rate')).toHaveText('0.00% a year');
    await row(page, BORROWER).getByRole('button').click();
    await expect(detail(page, 'Late part')).toHaveText(inUsdc(position.lateOwed));
    await expect(detail(page, 'Next deadline')).toHaveText(
      `${formatChainMoment(nextDeadline)}, passed`
    );
  });
});

// The partial-figures rule of `IUsdPrimeLens.Investments`: while Aave's balance or rate cannot be read, nothing is
// shown as the whole vault's, and what could not be read is never shown as zero.
for (const unreadable of ['balance', 'rate'] as const) {
  test(`while Aave’s ${unreadable} cannot be read, the pie and the 30-day rate are marked partial`, async ({
    page,
  }) => {
    await onSnapshot(async () => {
      await investPool();
      await testClient.setCode({
        address: USD_PRIME.venue,
        bytecode: unreadable === 'balance' ? VENUE_THAT_REVERTS : venueWithNoRate(usdc('400')),
      });
      await testClient.mine({ blocks: 1 });
      await openDetails(page);

      await expect(page.getByTestId('usd-prime-investments-partial')).toContainText(
        'Aave could not be read'
      );
      await expect(pie(page)).toContainText('total partial');
      await expect(page.getByTestId('usd-prime-past-rate')).toContainText('partial');
      await expect(row(page, 'Aave v3')).toContainText('impaired');
      await expect(column(page, 'Aave v3', 'rate')).toHaveText('Unknown');
      await expect(detail(page, 'Supply rate')).toHaveText('Unknown');
      await expect(detail(page, 'Balance')).toHaveText(
        unreadable === 'balance' ? 'Unknown' : '400.00 USDC'
      );
    });
  });
}

test('with no indexer, the 30-day rate is one share’s growth as the chain records it', async ({
  page,
}) => {
  await onSnapshot(async () => {
    // Twenty days with the money idle, so the last month's rate differs from the rate since launch.
    await giveShares(ACCOUNTS.whitelistedDepositor, '100');
    await testClient.increaseTime({ seconds: 20 * DAY_SECONDS });
    await investPool();
    await testClient.increaseTime({ seconds: 5 * DAY_SECONDS });
    await testClient.mine({ blocks: 1 });
    const monthStart = await publicClient.getBlock();
    await testClient.increaseTime({ seconds: 35 * DAY_SECONDS });
    await testClient.mine({ blocks: 1 });
    const head = await publicClient.getBlock();

    const sharePriceAt = (blockNumber: bigint) =>
      publicClient.readContract({
        address: vault,
        abi: usdPrimeVaultAbi,
        functionName: 'convertToAssets',
        args: [10n ** 18n],
        blockNumber,
      });
    const growth =
      Number(await sharePriceAt(head.number)) / Number(await sharePriceAt(monthStart.number));
    const windowSeconds = Number(head.timestamp - monthStart.timestamp);
    const yearly = growth ** ((365.25 * DAY_SECONDS) / windowSeconds) - 1;
    expect(yearly).toBeGreaterThan(0.01);

    await openDetails(page);
    const pastRate = page.getByTestId('usd-prime-past-rate');
    await expect(page.getByTestId('usd-prime-investments').getByRole('term')).toContainText([
      '30-day rate',
    ]);
    await expect(pastRate).toContainText(`${(yearly * 100).toFixed(2)}% a year`);
    await expect(page.getByTestId('vault-info').locator('dl').first()).not.toContainText(
      '30-day rate'
    );
  });
});
