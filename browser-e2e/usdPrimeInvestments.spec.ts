import type { Locator, Page } from '@playwright/test';
import { encodeFunctionData, encodeFunctionResult, parseAbi } from 'viem';

import { usdPrimeLensAbi } from '../src/abi/usdPrimeLens';
import { usdPrimeVaultAbi } from '../src/abi/usdPrimeVault';
import { formatUnitsWithSymbol } from '../src/lib/vaults/amounts';
import { ACCOUNTS, onSnapshot, publicClient, sendAs, testClient, USD_PRIME } from './chain';
import { expect, test } from './test';
import {
  asOperator,
  asYearlyRate,
  borrowerPositionOf,
  giveShares,
  investPool,
  lendToSecondBorrower,
  lensInvestments,
  listSecondBorrower,
  mineMonthWithPricesAroundItsStart,
  momentText,
  onContractRead,
  SECOND_BORROWER,
  SECOND_BORROWER_RATE_WAD,
  usdc,
  VENUE_THAT_REVERTS,
  venueWithNoBalance,
  venueWithNoRate,
} from './usdPrimeChain';

/**
 * The investments pie on the USD Prime page and the 30-day rate beside it, in a build with no indexer.
 *
 * Intent: Expand details holds a pie of the vault's investments and the interest rate across Aave and every borrower
 * together.
 *
 * Plain version: this opens Expand details and checks the pie and its figures against the blockchain.
 */
const vault = USD_PRIME.vault;
const vaultPath = `/vaults/${vault}`;
const BORROWER = 'DEVNET-BORROWER';
const DAY_SECONDS = 86_400;
const venueAbi = parseAbi([
  'function balance() view returns (uint256)',
  'function supplyRate() view returns (uint256)',
]);

const inUsdc = (units: bigint) => formatUnitsWithSymbol(units, 6, 'USDC');

const lensBorrower = async () => {
  const [borrower] = await publicClient.readContract({
    address: USD_PRIME.lens,
    abi: usdPrimeLensAbi,
    functionName: 'borrowers',
  });
  return borrower;
};

/**
 * The pool's projected rate after the performance fee, worked out from each place's own contract: what each borrower
 * not late is counted at times its rate, plus Aave's balance times its supply rate, over everything the vault holds.
 */
const expectedProjectedRate = async (
  earningBorrowers: { borrowerId: bigint; rateWad: bigint }[]
) => {
  const [aaveBalance, aaveRate, totalAssets, { performanceFeeWad }, borrowerEarnings] =
    await Promise.all([
      publicClient.readContract({
        address: USD_PRIME.venue,
        abi: venueAbi,
        functionName: 'balance',
      }),
      publicClient.readContract({
        address: USD_PRIME.venue,
        abi: venueAbi,
        functionName: 'supplyRate',
      }),
      publicClient.readContract({
        address: vault,
        abi: usdPrimeVaultAbi,
        functionName: 'totalAssets',
      }),
      publicClient.readContract({
        address: vault,
        abi: usdPrimeVaultAbi,
        functionName: 'feeConfig',
      }),
      Promise.all(
        earningBorrowers.map(
          async ({ borrowerId, rateWad }) =>
            (await borrowerPositionOf(borrowerId)).counted * rateWad
        )
      ),
    ]);
  const earning = borrowerEarnings.reduce((sum, earned) => sum + earned, aaveBalance * aaveRate);
  const wad = 10n ** 18n;
  return asYearlyRate((earning * (wad - performanceFeeWad)) / (totalAssets * wad));
};

const pie = (page: Page) => page.getByTestId('usd-prime-pie');
const row = (page: Page, name: string) => pie(page).locator(`li[data-slice="${name}"]`);
const column = (page: Page, name: string, which: 'share' | 'amount' | 'rate') =>
  row(page, name).locator(`[data-column="${which}"]`);
const details = (page: Page) => page.getByTestId('usd-prime-pie-details');
const detail = (page: Page, label: string) => details(page).locator(`[data-detail="${label}"] dd`);

/**
 * Points at a figure's info icon and checks the explanation it shows, opened under the value it explains and inside the
 * details panel, so the value stays readable beside it, and still open once the pointer has crossed the value onto it
 * (`docs/decisions/2026-12-13-usd-prime-page-words-match-what-the-contracts-do.md`).
 */
const expectTip = async (page: Page, label: string, text: string) => {
  const icon = details(page).locator(`[data-detail="${label}"] dt button`);
  await icon.hover();
  const tip = details(page).locator(`[data-detail="${label}"] [role="tooltip"]`);
  await expect(tip).toBeVisible();
  await expect(tip).toHaveText(text);
  const tipBox = (await tip.boundingBox())!;
  const valueBox = (await detail(page, label).boundingBox())!;
  const panelBox = (await details(page).boundingBox())!;
  expect(tipBox.y).toBeGreaterThanOrEqual(valueBox.y + valueBox.height);
  expect(tipBox.x).toBeGreaterThanOrEqual(panelBox.x);
  expect(tipBox.x + tipBox.width).toBeLessThanOrEqual(panelBox.x + panelBox.width);

  const iconBox = (await icon.boundingBox())!;
  await page.mouse.move(iconBox.x + iconBox.width / 2, tipBox.y + tipBox.height / 2, {
    steps: 12,
  });
  await expect(tip).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(tip).toBeHidden();
};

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

// A bug fixed when the vault was listed on Ethereum: its first borrower there was listed before accepting its terms,
// and the pie drew that borrower's row with no name. Named by its id instead, as docs/reference/vaults.md says.
test('a borrower that has not accepted its terms yet is named by its number in the pie', async ({
  page,
}) => {
  await onSnapshot(async () => {
    const borrowerId = await listSecondBorrower();
    const name = `Borrower ${borrowerId}`;
    await openDetails(page);
    await expect(pie(page).locator('li')).toHaveText([
      /^Cash/,
      /^Aave v3/,
      /^DEVNET-BORROWER/,
      new RegExp(`^${name}`),
    ]);
    await expect(column(page, name, 'amount')).toHaveText(inUsdc(0n));
  });
});

/**
 * How far inside the ring's hole the text in its middle stays, in pixels, measured against the widest segment a
 * selected slice draws. Negative once any line reaches the ring.
 */
const centerClearance = (page: Page) =>
  pie(page)
    .locator('svg')
    .first()
    .evaluate((svg) => {
      const ring = svg.getBoundingClientRect();
      const segments = [...svg.querySelectorAll('circle')];
      const widest = Math.max(
        ...segments.map((segment) => Number(segment.getAttribute('stroke-width')))
      );
      const innerRadius = segments[0].r.baseVal.value - widest / 2;
      const range = document.createRange();
      const text = document.createTreeWalker(svg.nextElementSibling!, NodeFilter.SHOW_TEXT);
      let farthest = 0;
      for (let node = text.nextNode(); node != null; node = text.nextNode()) {
        range.selectNodeContents(node);
        for (const line of range.getClientRects()) {
          for (const x of [line.left, line.right]) {
            for (const y of [line.top, line.bottom]) {
              farthest = Math.max(
                farthest,
                Math.hypot(x - ring.x - ring.width / 2, y - ring.y - ring.height / 2)
              );
            }
          }
        }
      }
      return (innerRadius * ring.width) / 100 - farthest;
    });

// The devnet pool holds over half a million USDC, whose total ran into the ring.
test('a total in the hundreds of thousands stays inside the ring', async ({ page }) => {
  await onSnapshot(async () => {
    await sendAs(ACCOUNTS.whitelistedDepositor, {
      address: USD_PRIME.usdc,
      abi: parseAbi(['function mint(address to, uint256 amount)']),
      functionName: 'mint',
      args: [ACCOUNTS.whitelistedDepositor, usdc('540000')],
    });
    await giveShares(ACCOUNTS.whitelistedDepositor, '540000');
    const { totalAssets } = await lensInvestments();
    await openDetails(page);

    const total = page.getByTestId('usd-prime-pie-total');
    await expect(total).toBeVisible();
    await expect(total).toHaveText(inUsdc(totalAssets));
    expect(await centerClearance(page)).toBeGreaterThan(0);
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
    // The rates read as the terms state them, 10% and 15% a year, and each info icon gives what that comes to over a
    // year compounded each second (`docs/decisions/2026-12-13-usd-prime-page-words-match-what-the-contracts-do.md`).
    await expect(detail(page, 'Agreed rate')).toHaveText('10.00% a year');
    await expect(detail(page, 'Penalty rate')).toHaveText('15.00% a year');
    await expectTip(
      page,
      'Agreed rate',
      'Interest is added every second, so over a full year it comes to 10.52%.'
    );
    await expectTip(
      page,
      'Penalty rate',
      'Charged on the late part instead of the agreed rate. Interest is added every second, so over a full year it comes to 16.18%.'
    );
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
    const secondBorrowerId = await lendToSecondBorrower('60');
    const onTime = { borrowerId: USD_PRIME.borrowerId, rateWad: 10n ** 17n };
    const second = { borrowerId: secondBorrowerId, rateWad: SECOND_BORROWER_RATE_WAD };
    await asOperator({
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'makeCall',
      args: [USD_PRIME.borrowerId, usdc('100')],
    });
    const { nextDeadline, terms } = await lensBorrower();
    const rateBefore = await expectedProjectedRate([onTime, second]);

    await openDetails(page);
    await expect(page.getByTestId('vault-page-rate')).toHaveText(rateBefore);
    await expect(pie(page).locator('li')).toHaveText([
      /^Cash/,
      /^Aave v3/,
      /^DEVNET-BORROWER/,
      /^ACME-TRADE-FINANCE/,
    ]);
    await expect(column(page, BORROWER, 'amount')).toHaveText(
      inUsdc((await borrowerPositionOf(USD_PRIME.borrowerId)).counted)
    );
    await expect(column(page, SECOND_BORROWER, 'amount')).toHaveText('60.00 USDC');
    // 12% a year, compounded each second.
    await expect(column(page, SECOND_BORROWER, 'rate')).toHaveText('12.75% a year');
    await row(page, BORROWER).getByRole('button').click();
    await expect(row(page, BORROWER)).not.toContainText('late');
    await expect(detail(page, 'Open calls')).toHaveText('1, 100.00 USDC');
    await expect(detail(page, 'Next deadline')).toHaveText(momentText(nextDeadline));

    await testClient.increaseTime({ seconds: Number(terms.noticePeriod) + 60 });
    await testClient.mine({ blocks: 1 });
    const { position } = await lensBorrower();
    expect(position.lateOwed).toBeGreaterThan(0n);
    const rateAfter = await expectedProjectedRate([second]);
    expect(rateAfter).not.toBe(rateBefore);

    await openDetails(page);
    await expect(page.getByTestId('vault-page-rate')).toHaveText(rateAfter);
    await expect(row(page, BORROWER)).toContainText('late');
    // The vault counts no interest on it while late, which the row says rather than a rate of 0.00% (`docs/decisions/2026-12-13-usd-prime-page-words-match-what-the-contracts-do.md`).
    await expect(column(page, BORROWER, 'rate')).toHaveText('paused');
    await expect(row(page, SECOND_BORROWER)).not.toContainText('late');
    await expect(column(page, SECOND_BORROWER, 'rate')).toHaveText('12.75% a year');
    await row(page, BORROWER).getByRole('button').click();
    await expect(detail(page, 'Late part')).toHaveText(inUsdc(position.lateOwed));
    await expectTip(
      page,
      'Late part',
      'Owed on repayments not made by their deadline. While any is unpaid, the vault counts no interest on this loan, so the share price does not grow from it. The borrower still owes that interest.'
    );
    await expect(detail(page, 'Agreed rate')).toHaveText('10.00% a year');
    await expect(detail(page, 'Next deadline')).toHaveText(`${momentText(nextDeadline)}, passed`);
  });
});

/**
 * How many lines each piece of a row's name cell is drawn on (the name, then its tag), and each word of it, a word
 * ending at a space or hyphen, where a name may wrap.
 */
const linesOfName = (page: Page, name: string) =>
  row(page, name)
    .locator('button > span')
    .first()
    .evaluate((cell) => {
      const range = document.createRange();
      const lines = () =>
        new Set([...range.getClientRects()].map((line) => Math.round(line.top))).size;
      return [...cell.childNodes].map((node) => {
        range.selectNodeContents(node);
        const piece = { text: node.textContent ?? '', lines: lines(), wordLines: [] as number[] };
        const words =
          node.nodeType === Node.TEXT_NODE ? (piece.text.match(/[^\s-]+[\s-]*/g) ?? []) : [];
        let start = 0;
        for (const word of words) {
          range.setStart(node, start);
          range.setEnd(node, start + word.trimEnd().length);
          piece.wordLines.push(lines());
          start += word.length;
        }
        return piece;
      });
    });

// In a window about 1280 wide the names broke letter by letter, one or two letters a line; at phone width a name may
// wrap between its words, never inside one (`docs/decisions/2026-12-13-usd-prime-page-words-match-what-the-contracts-do.md`).
test('in a laptop window, every name in the pie and its late tag stay on one line, and a phone wraps names only between words', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    await lendToSecondBorrower('60');
    await asOperator({
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'makeCall',
      args: [USD_PRIME.borrowerId, usdc('100')],
    });
    const { terms } = await lensBorrower();
    await testClient.increaseTime({ seconds: Number(terms.noticePeriod) + 60 });
    await testClient.mine({ blocks: 1 });

    for (const width of [1280, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await openDetails(page);
      await expect(row(page, BORROWER)).toContainText('late');
      for (const name of ['Cash', 'Aave v3', BORROWER, SECOND_BORROWER]) {
        const pieces = await linesOfName(page, name);
        expect(pieces[0].text).toBe(name);
        for (const piece of pieces)
          expect(piece, `${piece.text} at ${width} wide`).toMatchObject({ lines: 1 });
      }
      expect((await linesOfName(page, BORROWER)).map((piece) => piece.text)).toEqual([
        BORROWER,
        'late',
      ]);
    }

    await page.setViewportSize({ width: 390, height: 800 });
    await openDetails(page);
    await expect(row(page, BORROWER)).toContainText('late');
    for (const name of ['Cash', 'Aave v3', BORROWER, SECOND_BORROWER]) {
      const [namePiece, ...tags] = await linesOfName(page, name);
      expect(namePiece.text).toBe(name);
      expect(namePiece.wordLines.length, `${name} split into words`).toBeGreaterThan(0);
      for (const wordLines of namePiece.wordLines)
        expect(wordLines, `a word of ${name} at 390 wide`).toBe(1);
      for (const tag of tags) expect(tag, `${tag.text} at 390 wide`).toMatchObject({ lines: 1 });
    }
  });
});

// The partial-figures rule of `IUsdPrimeLens.Investments`: while Aave's balance or rate cannot be read, nothing is
// shown as the whole vault's, and what could not be read is never shown as zero. What could be read is shown, a rate
// of zero included.
for (const { unreadable, bytecode, balance, supplyRate } of [
  {
    unreadable: 'balance',
    bytecode: venueWithNoBalance(0n),
    balance: 'Unknown',
    supplyRate: '0.00% a year',
  },
  {
    unreadable: 'rate',
    bytecode: venueWithNoRate(usdc('400')),
    balance: '400.00 USDC',
    supplyRate: 'Unknown',
  },
  {
    unreadable: 'balance and rate',
    bytecode: VENUE_THAT_REVERTS,
    balance: 'Unknown',
    supplyRate: 'Unknown',
  },
]) {
  test(`while Aave’s ${unreadable} cannot be read, the pie and the 30-day rate are marked partial`, async ({
    page,
  }) => {
    await onSnapshot(async () => {
      await investPool();
      await testClient.setCode({ address: USD_PRIME.venue, bytecode });
      await testClient.mine({ blocks: 1 });
      await openDetails(page);

      await expect(page.getByTestId('usd-prime-investments-partial')).toContainText(
        'Aave could not be read'
      );
      await expect(pie(page)).toContainText('total partial');
      await expect(page.getByTestId('usd-prime-past-rate')).toContainText('partial');
      await expect(row(page, 'Aave v3')).toContainText('impaired');
      await expect(column(page, 'Aave v3', 'amount')).toHaveText(balance);
      // With no balance read, its part of the total is not known either.
      await expect(column(page, 'Aave v3', 'share')).toHaveText(
        balance === 'Unknown' ? 'Unknown' : /%$/
      );
      await expect(column(page, 'Aave v3', 'rate')).toHaveText(supplyRate);
      await expect(detail(page, 'Balance')).toHaveText(balance);
      await expect(detail(page, 'Supply rate')).toHaveText(supplyRate);
    });
  });
}

/** Answers the page's own `balance()` read of the venue, which the lens's reads do not go through. */
const onDirectVenueBalanceRead = (page: Page, handle: Parameters<typeof onContractRead>[3]) =>
  onContractRead(
    page,
    USD_PRIME.venue,
    encodeFunctionData({ abi: venueAbi, functionName: 'balance' }),
    handle
  );

test('an Aave balance the lens reads stays when the venue cannot be asked for it', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    await testClient.setCode({
      address: USD_PRIME.venue,
      bytecode: venueWithNoRate(usdc('400')),
    });
    await testClient.mine({ blocks: 1 });
    await onDirectVenueBalanceRead(page, (route) => route.abort());
    await openDetails(page);

    await expect(column(page, 'Aave v3', 'rate')).toHaveText('Unknown');
    await expect(column(page, 'Aave v3', 'amount')).toHaveText('400.00 USDC');
    await expect(detail(page, 'Balance')).toHaveText('400.00 USDC');
  });
});

// The lens can fail a read the page's own call gets an answer to, such as one that takes more gas than the lens gives.
test('an Aave balance the lens could not read stays Unknown when the venue answers more than zero', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    await testClient.setCode({ address: USD_PRIME.venue, bytecode: VENUE_THAT_REVERTS });
    await testClient.mine({ blocks: 1 });
    await onDirectVenueBalanceRead(page, (route, requestId) =>
      route.fulfill({
        json: {
          jsonrpc: '2.0',
          id: requestId,
          result: encodeFunctionResult({
            abi: venueAbi,
            functionName: 'balance',
            result: usdc('400'),
          }),
        },
      })
    );
    await openDetails(page);

    await expect(column(page, 'Aave v3', 'amount')).toHaveText('Unknown');
    await expect(column(page, 'Aave v3', 'share')).toHaveText('Unknown');
    await expect(detail(page, 'Balance')).toHaveText('Unknown');
  });
});

test('with no indexer, the 30-day rate is one share’s growth as the chain records it', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    const { start, head } = await mineMonthWithPricesAroundItsStart();
    const sharePriceAt = (blockNumber: bigint) =>
      publicClient.readContract({
        address: vault,
        abi: usdPrimeVaultAbi,
        functionName: 'convertToAssets',
        args: [10n ** 18n],
        blockNumber,
      });
    const growth =
      Number(await sharePriceAt(head.number)) / Number(await sharePriceAt(start.number));
    const windowSeconds = Number(head.timestamp - start.timestamp);
    const yearly = growth ** ((365.25 * DAY_SECONDS) / windowSeconds) - 1;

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
