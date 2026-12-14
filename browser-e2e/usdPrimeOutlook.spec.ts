import type { Page } from '@playwright/test';
import { type Address, encodeFunctionData, erc20Abi, type Hex, parseAbi, parseUnits } from 'viem';

import { usdPrimeVaultAbi } from '../src/abi/usdPrimeVault';
import {
  ACCOUNTS,
  balanceOf,
  onSnapshot,
  publicClient,
  RPC_URL,
  sendAs,
  testClient,
  USD_PRIME,
} from './chain';
import { expect, test } from './test';
import {
  asOperator,
  asTimelock,
  borrowerPositionOf,
  investPool,
  lendToSecondBorrower,
  onContractRead,
  passTime,
  scheduleAdminChange,
  usdc,
  VENUE_THAT_REVERTS,
  worthOf,
} from './usdPrimeChain';
import { openConnected } from './wallet';

/**
 * What the USD Prime page tells a saver before a loss and after one: the box for a scheduled loss or a late borrower,
 * the line for other scheduled admin changes, and the list of what moved the share value.
 *
 * The intent is the decision record `docs/decisions/2026-12-14-usd-prime-page-warns-savers-before-a-loss.md`: a saver
 * sees the date, the share value before and after and their own amount in USDC before a loss lands, with the rest
 * behind an info icon. What a loss will do is checked against the vault itself: the same loss is booked on a copy of
 * the chain, read there and undone.
 *
 * Plain version: this schedules losses on a test chain and checks that the page says in advance what they turn out to
 * be.
 */
const vault = USD_PRIME.vault;
const vaultPath = `/vaults/${vault}`;
const saver = ACCOUNTS.whitelistedDepositor;
const borrower = USD_PRIME.borrowerId;
const ONE_SHARE = parseUnits('1', 18);
const DAY = 86_400;

const warning = (page: Page) => page.getByTestId('usd-prime-warning');
const title = (page: Page) => page.getByTestId('usd-prime-warning-title');
const detail = (page: Page) => page.getByTestId('usd-prime-warning-detail');
const changesLine = (page: Page) => page.getByTestId('usd-prime-scheduled-changes');

const now = async () => (await publicClient.getBlock()).timestamp;

/** "Wed, Feb 10", as a person reads a calendar, with the year when it is not the chain's own. */
const dayOf = async (seconds: bigint) => {
  const [day, today] = [seconds, await now()].map((time) => new Date(Number(time) * 1000));
  return day.toLocaleDateString('en', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(day.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }),
  });
};
/** USDC units cut to four decimals, as the page shows one share's value in a sentence. */
const fourDecimals = (units: bigint) => (Math.floor(Number(units) / 100) / 1e4).toFixed(4);
const wholeUsdc = (units: bigint) => Math.round(Number(units) / 1e6).toLocaleString('en');

const vaultCall = (functionName: 'writeDown' | 'forgive', amount: bigint) =>
  encodeFunctionData({ abi: usdPrimeVaultAbi, functionName, args: [borrower, amount] });
const writeDownBy = async (whole: string) =>
  vaultCall('writeDown', (await borrowerPositionOf(borrower)).counted - usdc(whole));

/**
 * The warning's second line for a loss, from the vault's own figures: what one share and `shares` are worth now, and
 * what they are worth with the loss booked, read on a copy of the chain that is put back.
 */
const foretold = async (shares: bigint, bookLoss: () => Promise<unknown>) => {
  const before = [await worthOf(ONE_SHARE), await worthOf(shares)];
  const after: bigint[] = [];
  await onSnapshot(async () => {
    await bookLoss();
    after.push(await worthOf(ONE_SHARE), await worthOf(shares));
  });
  const shareValue = `${fourDecimals(before[0])} to about ${fourDecimals(after[0])} USDC.`;
  return { shareValue, forYou: ` For you: about ${wholeUsdc(before[1] - after[1])} USDC less.` };
};
const bookLossOf = (whole: string) => async () =>
  asTimelock({
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'writeDown',
    args: [borrower, (await borrowerPositionOf(borrower)).counted - usdc(whole)],
  });

/** Asks the devnet's borrower for 400 of its 500 USDC, due in its 7 days' notice, and gives back the deadline. */
const call400 = async () => {
  await asOperator({
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'makeCall',
    args: [borrower, usdc('400')],
  });
  const [call] = await publicClient.readContract({
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'borrowerCalls',
    args: [borrower],
  });
  return call.deadline;
};

const repay = async (payer: Address, borrowerId: bigint, assets: bigint) => {
  await sendAs(payer, {
    address: USD_PRIME.usdc,
    abi: erc20Abi,
    functionName: 'approve',
    args: [vault, assets],
  });
  await sendAs(payer, {
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'repay',
    args: [borrowerId, assets],
  });
};

/** Schedules a change that moves no money, whose line on the page shows that the timelock has been read. */
const scheduleHarmlessChange = () =>
  scheduleAdminChange(
    vault,
    encodeFunctionData({
      abi: usdPrimeVaultAbi,
      functionName: 'setRequestMinimums',
      args: [usdc('25'), 0n],
    }),
    20 * DAY
  );

test('a scheduled loss is warned of with its date, the share value before and after and the saver’s own amount, until it lands as foretold', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    await asOperator({
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'setDepositsOpen',
      args: [false],
    });
    const loss = await scheduleAdminChange(vault, await writeDownBy('120'), 5 * DAY);
    const { shareValue, forYou } = await foretold(await balanceOf(vault, saver), bookLossOf('120'));

    await openConnected(page, vaultPath, saver);
    // 120 of about 1,000 USDC.
    await expect(title(page)).toHaveText(`A loss of about 12% lands ${await dayOf(loss.readyAt)}`);
    await expect(detail(page)).toHaveText(`Share value ${shareValue}${forYou}`);
    await expect(page.getByTestId('usd-prime-deposits-closed')).toHaveText(
      'Deposits are off until then'
    );

    // The explanation opens under the box, and stays open while the pointer crosses the box to it.
    const icon = page.getByTestId('usd-prime-warning-title-info');
    const tip = page.getByTestId('usd-prime-warning-title-info-text');
    await icon.hover();
    await expect(tip).toBeVisible();
    await expect(tip).toContainText('a write-down of 120.00 USDC on the loan to DEVNET-BORROWER');
    await expect(tip).toContainText('can still be cancelled');
    const [iconBox, tipBox, warningBox] = [
      (await icon.boundingBox())!,
      (await tip.boundingBox())!,
      (await warning(page).boundingBox())!,
    ];
    expect(tipBox.y).toBeGreaterThanOrEqual(warningBox.y + warningBox.height);
    await page.mouse.move(iconBox.x + iconBox.width / 2, tipBox.y + tipBox.height / 2, {
      steps: 20,
    });
    await expect(tip).toBeVisible();
    await page.mouse.move(0, 0);

    await passTime(5 * DAY);
    await expect(title(page)).toHaveText('A loss of about 12% can land any time now');
    await expect(page.getByTestId('usd-prime-deposits-closed')).toHaveText(
      'Deposits are off until it lands'
    );

    const toldLoss = /to about ([\d.]+) USDC\. For you: about ([\d,]+) USDC less/;
    await expect(detail(page)).toHaveText(toldLoss);
    const toldJustBefore = toldLoss.exec(await detail(page).innerText())!;
    const heldBefore = await worthOf(await balanceOf(vault, saver));
    await loss.run();
    await expect(warning(page)).toHaveCount(0);
    const landed = await worthOf(ONE_SHARE);
    await expect(page.getByTestId('vault-page-share-price')).toHaveText(
      `${(Number(landed) / 1e6).toFixed(6)} USDC`
    );
    expect(Number(toldJustBefore[1])).toBeCloseTo(Number(landed) / 1e6, 3);
    const lost = heldBefore - (await worthOf(await balanceOf(vault, saver)));
    expect(toldJustBefore[2]).toBe(wholeUsdc(lost));
  });
});

test('several scheduled losses are added up, and a cancelled one is taken back off', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    const { counted } = await borrowerPositionOf(borrower);
    const writeDown = await scheduleAdminChange(vault, await writeDownBy('120'), 3 * DAY);
    const close = await scheduleAdminChange(
      vault,
      encodeFunctionData({
        abi: usdPrimeVaultAbi,
        functionName: 'closeBorrower',
        args: [borrower],
      }),
      6 * DAY
    );
    const closeLoan = () =>
      asTimelock({
        address: vault,
        abi: usdPrimeVaultAbi,
        functionName: 'closeBorrower',
        args: [borrower],
      });
    const { shareValue } = await foretold(ONE_SHARE, closeLoan);

    // No wallet is connected, so there is no amount of its own to give.
    await page.goto(vaultPath);
    await expect(title(page)).toHaveText(
      `Losses of about 50% land from ${await dayOf(writeDown.readyAt)}`
    );
    await expect(detail(page)).toHaveText(`Share value ${shareValue}`);

    await writeDown.cancel();
    await expect(title(page)).toHaveText(`A loss of about 50% lands ${await dayOf(close.readyAt)}`);
    const tip = page.getByTestId('usd-prime-warning-title-info-text');
    await page.getByTestId('usd-prime-warning-title-info').focus();
    await expect(tip).toContainText('the loan to DEVNET-BORROWER to be closed');
    expect(counted).toBeGreaterThan(usdc('499'));

    await close.cancel();
    await expect(warning(page)).toHaveCount(0);
  });
});

test('a late borrower is warned of with the days, the due date and what losing the payment would do, until the borrower pays', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    const deadline = await call400();
    await scheduleHarmlessChange();

    await openConnected(page, vaultPath, saver);
    // The timelock has been read, and a payment still inside its notice is no warning.
    await expect(changesLine(page)).toBeVisible();
    await expect(warning(page)).toHaveCount(0);

    await passTime(Number(deadline - (await now())) + 11 * DAY + 3600);
    const { shareValue, forYou } = await foretold(await balanceOf(vault, saver), bookLossOf('400'));
    await expect(title(page)).toHaveText(
      `A borrower is 11 days late: payment was due ${await dayOf(deadline)}`
    );
    await expect(detail(page)).toHaveText(
      `If the late payment never comes: share value ${shareValue}${forYou}`
    );
    const tip = page.getByTestId('usd-prime-warning-title-info-text');
    await page.getByTestId('usd-prime-warning-title-info').focus();
    await expect(tip).toContainText('DEVNET-BORROWER has not paid 400.00 USDC, due since');
    await expect(tip).toContainText('No loss is scheduled. If one is, its date shows here first.');

    // A scheduled loss leads, and the box still says how late the borrower is.
    const loss = await scheduleAdminChange(vault, await writeDownBy('120'), 5 * DAY);
    await expect(title(page)).toHaveText(`A loss of about 12% lands ${await dayOf(loss.readyAt)}`);
    await expect(detail(page)).toContainText('USDC less. A borrower is 11 days late.');

    await repay(USD_PRIME.borrowerReceiver, borrower, usdc('450'));
    await expect(warning(page)).toHaveCount(0);
    // The loan is now counted at less than the write-down would leave, so that one takes nothing.
    await expect(changesLine(page)).toContainText('2 admin changes are scheduled');
  });
});

// A loan is written down while the payment is still late, and the part already written off is not lost a second time.
test('after a write-down, a borrower still late is warned of with only what the share value still counts of the payment', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    const deadline = await call400();
    await passTime(Number(deadline - (await now())) + DAY + 3600);
    await bookLossOf('120')();
    await openConnected(page, vaultPath, saver);
    await expect(title(page)).toContainText('A borrower is 1 day late');
    // 400 USDC is late and 120 of the loan is already written off, which leaves about 280 to lose.
    await expect(detail(page)).toHaveText(
      / to about 0\.\d{4} USDC\. For you: about (27[89]|28[01]) USDC less\.$/
    );

    await bookLossOf('285')();
    await expect(detail(page)).toHaveText(
      'The share value already leaves the late payment out, so it would not fall further.'
    );
  });
});

test('the saver’s own amount counts shares waiting in a withdrawal request, and says at least when older requests are not read', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    const held = await balanceOf(vault, saver);
    const requestRedeem = (shares: bigint) =>
      sendAs(saver, {
        address: vault,
        abi: usdPrimeVaultAbi,
        functionName: 'requestRedeem',
        args: [shares, saver, saver, usdc('10')],
      });
    await asTimelock({
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'setRequestMinimums',
      args: [usdc('1'), ONE_SHARE],
    });
    await requestRedeem(held - parseUnits('300', 18));
    await scheduleAdminChange(vault, await writeDownBy('120'), 5 * DAY);
    const { shareValue, forYou } = await foretold(held, bookLossOf('120'));

    await openConnected(page, vaultPath, saver);
    await expect(detail(page)).toHaveText(`Share value ${shareValue}${forYou}`);

    // The page reads a wallet's newest 25 withdrawal requests, so the first one is past them.
    for (let request = 0; request < 25; request += 1) await requestRedeem(parseUnits('2', 18));
    await expect(detail(page)).toContainText('For you: at least ');
  });
});

/** The role OpenZeppelin's timelock gives to whoever may cancel, `keccak256("CANCELLER_ROLE")`. */
const CANCELLER_ROLE = '0xfd643c72710c63c0180259aba6b2d05451e3591a24e58b62239378085726f783';

test('other scheduled admin changes are counted in one line, and each is said in plain words behind its icon', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    const { lateFee, penaltyRateWad, ...terms } = await publicClient.readContract({
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'borrowerTerms',
      args: [borrower],
    });
    const fees = await publicClient.readContract({
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'feeConfig',
    });
    const onVault = (functionName: string, args: readonly unknown[]) =>
      encodeFunctionData({ abi: usdPrimeVaultAbi, functionName, args } as never);
    const onTimelock = (signature: Hex, args: string) => `${signature}${args}` as Hex;
    const changes: [Address, Hex, string][] = [
      [
        vault,
        onVault('setFees', [{ ...fees, depositFeeWad: parseUnits('0.01', 18) }]),
        'Deposit fee from 0.00% to 1.00%.',
      ],
      [
        vault,
        vaultCall('forgive', usdc('50')),
        '50.00 USDC that DEVNET-BORROWER owes is forgiven. The share value does not change.',
      ],
      [
        vault,
        onVault('setRequestMinimums', [usdc('25'), 0n]),
        'Smallest deposit from 100.00 USDC to 25.00 USDC. Smallest withdrawal from 100.00 shares to 0.00 shares.',
      ],
      [
        vault,
        onVault('proposeBorrowerTerms', [
          borrower,
          {
            ...terms,
            lateFee,
            penaltyRateWad,
            rateWad: parseUnits('0.12', 18),
            noticePeriod: BigInt(14 * DAY),
          },
        ]),
        'New terms are offered to DEVNET-BORROWER: up to 1,000,000.00 USDC at 12.00% a year, with 14 days to repay when asked. They start once it accepts.',
      ],
      [
        USD_PRIME.depositScreener,
        encodeFunctionData({
          abi: [
            {
              type: 'function',
              name: 'setScreeningFee',
              stateMutability: 'nonpayable',
              inputs: [{ type: 'uint256', name: 'fee' }],
              outputs: [],
            },
          ],
          args: [usdc('7')],
        }),
        'The fee for checking a deposit goes from 5.00 USDC to 7.00 USDC.',
      ],
      // updateDelay(uint256)
      [
        USD_PRIME.timelock,
        onTimelock(
          '0x64d62353',
          BigInt(2 * DAY)
            .toString(16)
            .padStart(64, '0')
        ),
        'Changes scheduled after it wait at least 2 days before they can run.',
      ],
      // grantRole(bytes32,address)
      [
        USD_PRIME.timelock,
        onTimelock(
          '0x2f2ff15d',
          `${CANCELLER_ROLE.slice(2)}${saver.slice(2).toLowerCase().padStart(64, '0')}`
        ),
        `${saver} gets the right to cancel scheduled changes.`,
      ],
      [vault, '0xdeadbeef', `A change this page can’t read, to the contract ${vault}.`],
      [
        USD_PRIME.usdc,
        '0xdeadbeef',
        `A change this page can’t read, to the contract ${USD_PRIME.usdc}.`,
      ],
      [
        vault,
        encodeFunctionData({
          abi: parseAbi(['function upgradeToAndCall(address newImplementation, bytes data)']),
          args: [USD_PRIME.depositScreener, '0x'],
        }),
        `The vault’s code is replaced with the one at ${USD_PRIME.depositScreener}, which can change any of its rules.`,
      ],
    ];
    const scheduled = [];
    for (const [index, [target, data]] of changes.entries()) {
      scheduled.push(await scheduleAdminChange(target, data, (index + 2) * DAY));
    }

    await page.goto(vaultPath);
    await expect(changesLine(page)).toHaveText(
      `10 admin changes are scheduled, the first for ${await dayOf(scheduled[0].readyAt)}`
    );
    await expect(warning(page)).toHaveCount(0);
    await page.getByTestId('usd-prime-scheduled-changes-info').hover();
    const rows = page.getByTestId('usd-prime-scheduled-change');
    await expect(rows.first()).toBeVisible();
    await expect(rows).toHaveCount(changes.length);
    for (const [index, [, , words]] of changes.entries()) {
      await expect(rows.nth(index)).toContainText(words);
    }

    // One cancelled and one run leave the line, and a loss scheduled beside the rest is said in the box instead.
    await scheduled[1].cancel();
    await expect(changesLine(page)).toContainText('9 admin changes are scheduled');
    await passTime(2 * DAY);
    await expect(changesLine(page)).toHaveText(
      '9 admin changes are scheduled, the first ready to run now'
    );
    await scheduled[0].run();
    await scheduleAdminChange(vault, await writeDownBy('120'), 30 * DAY);
    await expect(changesLine(page)).toHaveText(
      `8 other admin changes are scheduled, the first for ${await dayOf(scheduled[2].readyAt)}`
    );
    await expect(warning(page)).toBeVisible();
  });
});

// A read that fails must not look like a page with nothing to warn of.
test('when the late loans or the timelock cannot be read, the page says it could not check', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    await scheduleAdminChange(vault, await writeDownBy('120'), 5 * DAY);
    const unreadable = new Set<'timelock' | 'loans'>(['timelock']);
    const refuse =
      (what: 'timelock' | 'loans') =>
      async (route: Parameters<Parameters<typeof onContractRead>[3]>[0]) =>
        unreadable.has(what) ? route.abort() : route.fallback();
    const selectorOf = (functionName: 'borrowerIds') =>
      encodeFunctionData({ abi: usdPrimeVaultAbi, functionName });
    // getMinDelay()
    await onContractRead(page, USD_PRIME.timelock, '0xf27a0c92', refuse('timelock'));
    await onContractRead(page, vault, selectorOf('borrowerIds'), refuse('loans'));

    await page.goto(vaultPath);
    const unchecked = page.getByTestId('usd-prime-outlook-unchecked');
    await expect(unchecked).toHaveText('Could not check for scheduled losses. Trying again.');
    await expect(warning(page)).toHaveCount(0);

    unreadable.add('loans');
    unreadable.delete('timelock');
    await expect(unchecked).toHaveText('Could not check for late loans. Trying again.');
    // What the write-down takes cannot be worked out without the loan, so it is listed with the other changes.
    await expect(changesLine(page)).toContainText('1 admin change is scheduled');

    unreadable.clear();
    await expect(title(page)).toContainText('A loss of about 12% lands');
    await expect(unchecked).toHaveCount(0);
  });
});

test('while Aave cannot be read, a scheduled loss is given in USDC and no share value is worked out', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    const loss = await scheduleAdminChange(vault, await writeDownBy('120'), 5 * DAY);
    await testClient.setCode({ address: USD_PRIME.venue, bytecode: VENUE_THAT_REVERTS });
    await testClient.mine({ blocks: 1 });
    await openConnected(page, vaultPath, saver);
    await expect(title(page)).toHaveText(
      `A loss of 120.00 USDC lands ${await dayOf(loss.readyAt)}`
    );
    await expect(detail(page)).toHaveText(
      'What that does to the share value can’t be worked out while Aave can’t be read.'
    );
  });
});

test('what moved the share value is listed with its date and its step, and late interest on a sound loan is not', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    await page.goto(vaultPath);
    await page.getByTestId('vault-info-details').getByText('Expand details').click();
    await expect(page.getByTestId('share-value-moves-none')).toHaveText('No loss so far.');

    // The second borrower pays late and in full, with its late fee: earnings on a loan never written down.
    const second = await lendToSecondBorrower('50');
    await asOperator({
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'makeCall',
      args: [second, usdc('50')],
    });
    await passTime(20 * DAY);
    await repay(saver, second, usdc('160'));
    const { counted: countedOfSecond, owed: owedOfSecond } = await borrowerPositionOf(second);
    expect([countedOfSecond, owedOfSecond]).toEqual([0n, 0n]);

    await bookLossOf('120')();
    const lossBlock = await publicClient.getBlock();
    await passTime(3 * DAY);
    const { counted } = await borrowerPositionOf(borrower);
    const paidBack = counted + usdc('70');
    await repay(saver, borrower, paidBack);
    const repaymentBlock = await publicClient.getBlock();
    const { owed } = await borrowerPositionOf(borrower);
    await asTimelock({
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'forgive',
      args: [borrower, owed],
    });

    const step = async (blockNumber: bigint) =>
      `${fourDecimals(await worthOf(ONE_SHARE, blockNumber - 1n))} to ${fourDecimals(await worthOf(ONE_SHARE, blockNumber))}`;
    const rows = page.getByTestId('share-value-move');
    await expect(rows).toHaveCount(3);
    const whats = rows.getByTestId('share-value-move-what');
    const values = rows.getByTestId('share-value-move-value');
    await expect(whats.nth(0)).toHaveText(/^Debt forgiven: 5\d\.\d\d USDC$/);
    await expect(values.nth(0)).toHaveText('No change');
    // The interest of one second more than the read above is counted too, so the cent may differ.
    await expect(whats.nth(1)).toHaveText(/^Paid back after a loss: (69\.99|70\.00) USDC$/);
    await expect(values.nth(1)).toHaveText(await step(repaymentBlock.number));
    await expect(whats.nth(2)).toHaveText('Loss: 120.00 USDC');
    await expect(values.nth(2)).toHaveText(await step(lossBlock.number));
    await expect(rows.nth(2)).toContainText(
      new Date(Number(lossBlock.timestamp) * 1000).toLocaleDateString('en', { dateStyle: 'medium' })
    );
    await expect(rows.nth(2)).toContainText(/-\d\d\.\d\d%/);
  });
});

/** Makes the page's event scans fail while its other reads go through. */
const refuseEventReads = (page: Page) =>
  page.route(
    (url) => url.origin === new URL(RPC_URL).origin,
    (route) =>
      (route.request().postDataJSON() as { method: string }).method === 'eth_getLogs'
        ? route.abort()
        : route.fallback()
  );

// Seen in use: one 12% loss read as "-76.73% a year".
test('a loss in the last 30 days is given as a plain change, never as a yearly rate', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    await passTime(40 * DAY);
    const windowStart = await publicClient.getBlock();
    await passTime(20 * DAY);
    await bookLossOf('120')();
    await passTime(10 * DAY);
    const change =
      Number(await worthOf(ONE_SHARE)) / Number(await worthOf(ONE_SHARE, windowStart.number)) - 1;

    await page.goto(vaultPath);
    await page.getByTestId('vault-info-details').getByText('Expand details').click();
    const pastRate = page.getByTestId('usd-prime-past-rate');
    await expect(pastRate).toHaveText(`${(change * 100).toFixed(2)}%`);
    const investments = page.getByTestId('usd-prime-investments');
    await expect(investments.getByRole('term').filter({ hasText: '30-day' })).toContainText(
      '30-day change'
    );
    await expect(investments).toContainText(
      'Over the last 30 days. Not a yearly rate, because it includes a one-time loss.'
    );
  });
});

test('when the vault’s events cannot be read, no yearly rate is given and the list says it may be short', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    await passTime(40 * DAY);
    await refuseEventReads(page);
    await page.goto(vaultPath);
    await page.getByTestId('vault-info-details').getByText('Expand details').click();
    const pastRate = page.getByTestId('usd-prime-past-rate');
    await expect(pastRate).toHaveText(/^\+\d\.\d\d%\s*$/);
    await expect(page.getByTestId('usd-prime-investments')).toContainText(
      'Not a yearly rate, because the page could not check for a one-time loss.'
    );
    await expect(page.getByTestId('share-value-moves-unchecked')).toBeVisible();
    await expect(page.getByTestId('usd-prime-outlook-unchecked')).toHaveText(
      'Could not check for scheduled losses. Trying again.'
    );
  });
});
