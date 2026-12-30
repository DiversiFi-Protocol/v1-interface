import type { Page, Route } from '@playwright/test';
import {
  type Address,
  encodeEventTopics,
  encodeFunctionData,
  erc20Abi,
  formatUnits,
  type Hex,
  parseAbi,
  parseUnits,
  toHex,
} from 'viem';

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
import { expectNotes, readsOneBlock, serviceBehind, watchNotes } from './failedReads';
import { expect, test } from './test';
import {
  asOperator,
  asTimelock,
  borrowerPositionOf,
  depositScreeningFee,
  investPool,
  lendToSecondBorrower,
  onContractRead,
  passTime,
  repay,
  runAdminBatch,
  scheduleAdminChange,
  setFees,
  settleDeposits,
  setWhitelisted,
  usdc,
  VENUE_THAT_REVERTS,
  worthOf,
} from './usdPrimeChain';
import { connectWallet, installWallet, openConnected } from './wallet';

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
/** A rough amount as the page gives one: whole USDC from a hundred up, cents below. */
const roughUsdc = (units: bigint) =>
  units < usdc('100')
    ? (Number(units) / 1e6).toFixed(2)
    : Math.round(Number(units) / 1e6).toLocaleString('en');

const vaultCall = (functionName: 'writeDown' | 'forgive', amount: bigint) =>
  encodeFunctionData({ abi: usdPrimeVaultAbi, functionName, args: [borrower, amount] });
const writeDownBy = async (whole: string) =>
  vaultCall('writeDown', (await borrowerPositionOf(borrower)).counted - usdc(whole));

/**
 * The invested pool a day on. Until interest has lifted the share value off 1.0000 USDC, the few seconds between the
 * block the page reads and the one a test reads can turn its last shown digit over.
 */
const investPoolYesterday = async () => {
  await investPool();
  await passTime(DAY);
};

/**
 * The invested pool with its contracts' first blocks more than 500 blocks back.
 *
 * The page rereads 64 blocks, but none from before a contract's first block, which it looks for on each visit. On a
 * chain just started that block is nearer than 64 blocks, so a reading starts there instead. anvil keeps the state of
 * its newest 500 blocks in memory, reverted ones included, and with `--max-persisted-states 0` answers for no older
 * one: a first block forgotten partway through a test has the next visit start from block 0.
 */
const investPoolLongAfterDeploy = async () => {
  await investPool();
  await testClient.mine({ blocks: 500 });
};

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
  return { shareValue, forYou: ` For you: about ${roughUsdc(before[1] - after[1])} USDC less.` };
};
const writeDownTo = (borrowerId: bigint, counted: bigint) =>
  asTimelock({
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'writeDown',
    args: [borrowerId, counted],
  });
const bookLossOf = (whole: string) => async () =>
  writeDownTo(borrower, (await borrowerPositionOf(borrower)).counted - usdc(whole));

/** Asks the devnet's borrower to repay `whole` USDC, due in its 7 days' notice, and gives back the deadline. */
const callIn = async (whole: string) => {
  await asOperator({
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'makeCall',
    args: [borrower, usdc(whole)],
  });
  const [call] = await publicClient.readContract({
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'borrowerCalls',
    args: [borrower],
  });
  return call.deadline;
};

/** One of the page's event scans: the contract asked, in lower case, and the blocks. */
type EventRead = { contract: string; from: number; to: number };

/**
 * Hands each of the page's event scans to `handle` until the function it gives back is called. The page's other reads
 * go through.
 */
const onEventReads = async (
  page: Page,
  handle: (route: Route, read: EventRead) => Promise<void>
) => {
  let isOn = true;
  await page.route(
    (url) => url.origin === new URL(RPC_URL).origin,
    (route) => {
      const { method, params } = route.request().postDataJSON() as {
        method: string;
        params: { address: string; fromBlock: Hex; toBlock: Hex }[];
      };
      if (!isOn || method !== 'eth_getLogs') return route.fallback();
      const { address, fromBlock, toBlock } = params[0];
      return handle(route, {
        contract: address.toLowerCase(),
        from: Number(fromBlock),
        to: Number(toBlock),
      });
    }
  );
  return () => {
    isOn = false;
  };
};
const refuseEventReads = (page: Page) => onEventReads(page, (route) => route.abort());

/** Holds the page's scans of the vault's own events, and nothing else, until `letThrough` is called. */
const holdVaultEventReads = async (page: Page) => {
  const held: (() => void)[] = [];
  const stopHolding = await onEventReads(page, async (route, { contract }) => {
    if (contract === vault.toLowerCase()) {
      await new Promise<void>((release) => held.push(release));
    }
    await route.fallback();
  });
  return {
    held,
    letThrough: () => {
      stopHolding();
      held.splice(0).forEach((release) => release());
    },
  };
};

/** Holds the page's reading of what waits in the timelock, and so of a newer block's warning, while `isHeld.now`. */
const holdTimelockReads = async (page: Page) => {
  const isHeld = { now: false };
  const held: (() => void)[] = [];
  // getMinDelay(), the first read of what waits in the timelock
  await onContractRead(page, USD_PRIME.timelock, '0xf27a0c92', async (route) => {
    if (isHeld.now) await new Promise<void>((release) => held.push(release));
    await route.fallback();
  });
  return {
    isHeld,
    letThrough: () => {
      isHeld.now = false;
      held.splice(0).forEach((release) => release());
    },
  };
};

const [LEDGER_EVENT] = encodeEventTopics({ abi: usdPrimeVaultAbi, eventName: 'BorrowerLedger' });
const [FORGIVEN_EVENT] = encodeEventTopics({ abi: usdPrimeVaultAbi, eventName: 'Forgiven' });

/** Schedules a change that moves no money, whose line on the page shows that the timelock has been read. */
const scheduleHarmlessChange = (salt?: Hex) =>
  scheduleAdminChange(
    vault,
    encodeFunctionData({
      abi: usdPrimeVaultAbi,
      functionName: 'setRequestMinimums',
      args: [usdc('25'), 0n],
    }),
    20 * DAY,
    salt
  );

/** The box for a scheduled loss of 120 of about 1,000 USDC, while part of the timelock's history does not read. */
const expectWarnedWhileUnchecked = async (page: Page, loss: { readyAt: bigint }) => {
  await expect(page.getByTestId('usd-prime-outlook-unchecked')).toHaveText(
    'Could not check for scheduled losses. Trying again.'
  );
  await expect(title(page)).toHaveText(
    `If no more is repaid, a loss of about 12% lands ${await dayOf(loss.readyAt)}`
  );
};

test('a scheduled loss is warned of with its date, the share value before and after and the saver’s own amount, until it lands as foretold', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPoolYesterday();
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
    await expect(title(page)).toHaveText(
      `If no more is repaid, a loss of about 12% lands ${await dayOf(loss.readyAt)}`
    );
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
    await expect(title(page)).toHaveText(
      'If no more is repaid, a loss of about 12% can land any time now'
    );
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
    expect(toldJustBefore[2]).toBe(roughUsdc(lost));
  });
});

// The page keeps its look-out for losses per account and block, and the figures it read with no wallet stand in while a
// wallet that connects is read: a look-out made from those would leave the saver's amount out until the next block.
test('a saver who connects a wallet while a loss is warned of is told their own amount at the block already shown', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPoolYesterday();
    await scheduleAdminChange(vault, await writeDownBy('120'), 5 * DAY);
    const { shareValue, forYou } = await foretold(await balanceOf(vault, saver), bookLossOf('120'));

    await installWallet(page, saver);
    await page.goto(vaultPath);
    await expect(detail(page)).toHaveText(`Share value ${shareValue}`);
    await connectWallet(page, saver);
    await expect(detail(page)).toHaveText(`Share value ${shareValue}${forYou}`);
  });
});

test('several scheduled losses are added up, a cancelled one is taken back off, and money repaid first makes the rest smaller', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPoolYesterday();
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
      `If no more is repaid, losses of about 50% land from ${await dayOf(writeDown.readyAt)}`
    );
    await expect(detail(page)).toHaveText(`Share value ${shareValue}`);

    await writeDown.cancel();
    await expect(title(page)).toHaveText(
      `If no more is repaid, a loss of about 50% lands ${await dayOf(close.readyAt)}`
    );
    const tip = page.getByTestId('usd-prime-warning-title-info-text');
    await page.getByTestId('usd-prime-warning-title-info').focus();
    await expect(tip).toContainText('the loan to DEVNET-BORROWER to be closed');
    await expect(tip).toContainText('Anything repaid first makes the loss smaller.');
    expect(counted).toBeGreaterThan(usdc('499'));

    await repay(saver, borrower, usdc('200'));
    const afterRepayment = await foretold(ONE_SHARE, closeLoan);
    await expect(title(page)).toHaveText(
      `If no more is repaid, a loss of about 30% lands ${await dayOf(close.readyAt)}`
    );
    await expect(detail(page)).toHaveText(`Share value ${afterRepayment.shareValue}`);

    await close.cancel();
    await expect(warning(page)).toHaveCount(0);
  });
});

test('a late borrower is warned of with the days, the due date and what losing the payment would do, until the borrower pays', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    const deadline = await callIn('400');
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
    await expect(title(page)).toHaveText(
      `If no more is repaid, a loss of about 12% lands ${await dayOf(loss.readyAt)}`
    );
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
    const deadline = await callIn('400');
    await passTime(Number(deadline - (await now())) + DAY + 3600);
    await bookLossOf('120')();
    const loss = await scheduleAdminChange(vault, await writeDownBy('60'), 5 * DAY);

    // Neither warning waits for the vault's events, which can take long to read the first time.
    const { held, letThrough } = await holdVaultEventReads(page);
    await openConnected(page, vaultPath, saver);
    await expect(title(page)).toContainText(`lands ${await dayOf(loss.readyAt)}`);
    await expect(detail(page)).toContainText('USDC less. A borrower is 1 day late.');
    await loss.cancel();
    await expect(title(page)).toContainText('A borrower is 1 day late: payment was due');
    expect(held.length).toBeGreaterThan(0);
    // What is written off comes from those events. Until they read, all the share value still counts, about 380 USDC,
    // is the most the 400 that is late could take.
    await expect(detail(page)).toHaveText(
      / to no less than 0\.\d{4} USDC\. For you: up to (379|38[01]) USDC less\.$/
    );
    await page.getByTestId('usd-prime-warning-title-info').focus();
    await expect(page.getByTestId('usd-prime-warning-title-info-text')).toContainText(
      'What was already written off is not read yet, so this is the most it could be.'
    );

    // With the 120 known to be written off already, about 280 is left to lose.
    letThrough();
    await expect(detail(page)).toHaveText(
      / to about 0\.\d{4} USDC\. For you: about (27[89]|28[01]) USDC less\.$/
    );

    await bookLossOf('285')();
    await expect(detail(page)).toHaveText(
      'The share value already leaves the late payment out, so it would not fall further.'
    );
  });
});

// A late fee is owed on top of what the share value counts, and the one charged can differ from the one in force now.
test('what a late payment puts at risk is the same whatever late fee the borrower has agreed to since', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    const deadline = await callIn('400');
    await passTime(Number(deadline - (await now())) + DAY + 3600);
    await bookLossOf('120')();
    const agreeToLateFee = async (lateFee: bigint) => {
      const terms = await publicClient.readContract({
        address: vault,
        abi: usdPrimeVaultAbi,
        functionName: 'borrowerTerms',
        args: [borrower],
      });
      const args = [borrower, { ...terms, lateFee }] as const;
      await asTimelock({
        address: vault,
        abi: usdPrimeVaultAbi,
        functionName: 'proposeBorrowerTerms',
        args,
      });
      await sendAs(USD_PRIME.borrowerDrawer, {
        address: vault,
        abi: usdPrimeVaultAbi,
        functionName: 'acceptBorrowerTerms',
        args,
      });
    };
    // The vault has charged its 500 USDC late fee. 400 USDC is late and 120 of the loan is written off.
    const about280 =
      /^If the late payment never comes: .*For you: about (27[89]|28[01]) USDC less\.$/;
    await agreeToLateFee(usdc('650'));
    await openConnected(page, vaultPath, saver);
    await expect(detail(page)).toHaveText(about280);

    await agreeToLateFee(0n);
    await scheduleHarmlessChange();
    // Its line shows that the box is of a block after the second agreement.
    await expect(changesLine(page)).toBeVisible();
    await expect(detail(page)).toHaveText(about280);
  });
});

test('the saver’s own amount counts shares waiting in a withdrawal request, and is a floor when older requests are not read', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPoolYesterday();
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
    // They lose about 37.487 of the 120 USDC the 1,000 shares do, which the nearest cent would overstate.
    const countedShares = parseUnits('312.43', 18);
    await requestRedeem(held - countedShares);
    await scheduleAdminChange(vault, await writeDownBy('120'), 5 * DAY);
    const { shareValue, forYou } = await foretold(held, bookLossOf('120'));

    await openConnected(page, vaultPath, saver);
    await expect(detail(page)).toHaveText(`Share value ${shareValue}${forYou}`);

    // The page reads a wallet's newest 25 withdrawal requests, so the first one is past them and left out.
    for (let request = 0; request < 25; request += 1) await requestRedeem(parseUnits('2', 18));
    const floor = /For you: at least (\d\d\.\d\d) USDC less\.$/;
    await expect(detail(page)).toHaveText(floor);
    const told = Number(floor.exec(await detail(page).innerText())![1]);
    const worth = [await worthOf(countedShares)];
    await onSnapshot(async () => {
      await bookLossOf('120')();
      worth.push(await worthOf(countedShares));
    });
    const lost = Number(worth[0] - worth[1]) / 1e6;
    expect(told).toBeLessThanOrEqual(lost);
    expect(told).toBeGreaterThan(lost - 0.01);
  });
});

test('the saver’s own amount counts the shares of a settled deposit not collected yet, and is said to be unknown while the vault will not show them', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPoolYesterday();
    const depositor = ACCOUNTS.screenedDepositor;
    await setWhitelisted(depositor, true);
    await sendAs(depositor, {
      address: USD_PRIME.usdc,
      abi: erc20Abi,
      functionName: 'approve',
      args: [vault, usdc('500')],
    });
    await sendAs(depositor, {
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'requestDeposit',
      args: [usdc('500'), depositor, depositor, usdc('10')],
    });
    await settleDeposits();
    const uncollected = await publicClient.readContract({
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'maxMint',
      args: [depositor],
    });
    expect(await balanceOf(vault, depositor)).toBe(0n);
    expect(uncollected).toBeGreaterThan(parseUnits('490', 18));
    await scheduleAdminChange(vault, await writeDownBy('120'), 5 * DAY);
    const { shareValue, forYou } = await foretold(uncollected, bookLossOf('120'));

    await openConnected(page, vaultPath, depositor);
    await expect(detail(page)).toHaveText(`Share value ${shareValue}${forYou}`);

    // A frozen wallet's settled deposit reads as no shares, and here it is all the wallet has.
    await asOperator({
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'setFrozen',
      args: [depositor, true],
    });
    await expect(detail(page)).toHaveText(
      `Share value ${shareValue} Your own amount can’t be worked out: not all of your requests could be read.`
    );
  });
});

test('while a newer block is read, the warning stays as that of the block before, tagged, and is never made of two blocks', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    await scheduleAdminChange(vault, await writeDownBy('120'), 5 * DAY);
    const { isHeld, letThrough } = await holdTimelockReads(page);
    const updating = page.getByTestId('usd-prime-warning-updating');
    const pageUpdating = page.getByTestId('vault-outlook-updating');

    isHeld.now = true;
    await openConnected(page, vaultPath, saver);
    await expect(page.getByTestId('vault-page-share-price')).toContainText('USDC');
    // Nothing has been found out yet, which must not read as nothing to warn of.
    await expect(pageUpdating).toBeVisible();
    await expect(warning(page)).toHaveCount(0);
    letThrough();
    const about120 = /For you: about (119|120) USDC less\.$/;
    await expect(detail(page)).toHaveText(about120);
    await expect(updating).toHaveCount(0);
    await expect(pageUpdating).toHaveCount(0);

    isHeld.now = true;
    await sendAs(saver, {
      address: vault,
      abi: erc20Abi,
      functionName: 'transfer',
      args: [ACCOUNTS.operator, (await balanceOf(vault, saver)) / 2n],
    });
    await expect(page.getByTestId('vault-page-position')).toContainText(/^(499|500)\./);
    await expect(updating).toBeVisible();
    await expect(detail(page)).toHaveText(about120);
    letThrough();
    await expect(detail(page)).toHaveText(/For you: about (59|60)\.\d\d USDC less\.$/);
    await expect(updating).toHaveCount(0);
  });
});

/** The role OpenZeppelin's timelock gives to whoever may cancel, `keccak256("CANCELLER_ROLE")`. */
const CANCELLER_ROLE = '0xfd643c72710c63c0180259aba6b2d05451e3591a24e58b62239378085726f783';

test('other scheduled admin changes are counted in one line, and each is said in plain words behind its icon', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    // Both fees read 0.51% to two decimals, as the figures under Expand details give them.
    await setFees({
      depositFeeWad: parseUnits('0.00501', 18),
      performanceFeeWad: parseUnits('0.1', 18),
    });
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
    // Raised by less than a cent, which two decimals would not show.
    const screeningFee = await depositScreeningFee();
    const raisedScreeningFee = screeningFee + usdc('0.004');
    const onVault = (functionName: string, args: readonly unknown[]) =>
      encodeFunctionData({ abi: usdPrimeVaultAbi, functionName, args } as never);
    const onTimelock = (signature: Hex, args: string) => `${signature}${args}` as Hex;
    const changes: [Address, Hex, string][] = [
      [
        vault,
        onVault('setFees', [{ ...fees, depositFeeWad: parseUnits('0.00509', 18) }]),
        'Deposit fee from 0.501% to 0.509%.',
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
          args: [raisedScreeningFee],
        }),
        `The fee for checking a deposit goes from ${(Number(screeningFee) / 1e6).toFixed(2)} USDC to ${formatUnits(raisedScreeningFee, 6)} USDC.`,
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
test('when the late loans or the timelock cannot be read, the page says it could not check, and a scheduled loss it knows of keeps its date', async ({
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
    await expect(title(page)).toHaveText(
      `A write-down is scheduled for ${await dayOf(loss.readyAt)}`
    );
    await expect(detail(page)).toHaveText(
      'The loans could not be read, so what it takes, if anything, can’t be worked out right now.'
    );
    await expect(page.getByTestId('usd-prime-deposits-closed')).toHaveText(
      'Deposits are off until then'
    );
    await expect(changesLine(page)).toHaveCount(0);

    const close = await scheduleAdminChange(
      vault,
      encodeFunctionData({
        abi: usdPrimeVaultAbi,
        functionName: 'closeBorrower',
        args: [borrower],
      }),
      6 * DAY
    );
    await expect(title(page)).toHaveText(
      `Write-downs or loan closings are scheduled from ${await dayOf(loss.readyAt)}`
    );
    await loss.cancel();
    await expect(title(page)).toHaveText(
      `A loan closing is scheduled for ${await dayOf(close.readyAt)}`
    );
    await passTime(6 * DAY);
    await expect(title(page)).toHaveText('A loan closing can run any time now');

    unreadable.clear();
    await expect(title(page)).toHaveText(
      'If no more is repaid, a loss of about 50% can land any time now'
    );
    await expect(unchecked).toHaveCount(0);
  });
});

// Intent: a note that something did not load stays up until a read answers; and, from the decision record above, a saver
// sees a loss before it lands, so one the page knows of never leaves it because a newer block could not be read.
test('when a newer block’s outlook cannot be read, the page says so and keeps the loss it knows of, tagged, until it can', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPoolYesterday();
    const loss = await scheduleAdminChange(vault, await writeDownBy('120'), 5 * DAY);
    const reads = await serviceBehind(page, { picks: readsOneBlock });
    await page.clock.install();
    await page.goto(vaultPath);
    // 120 of about 1,000 USDC.
    const warned = `If no more is repaid, a loss of about 12% lands ${await dayOf(loss.readyAt)}`;
    await expect(title(page)).toHaveText(warned);
    await expect(page.getByTestId('usd-prime-outlook-unchecked')).toHaveCount(0);

    reads.refuse();
    await testClient.mine({ blocks: 1 });
    await page.clock.fastForward('00:10');
    const notes = {
      '[data-testid="usd-prime-outlook-unchecked"]':
        'Could not check for late loans or scheduled losses. Trying again.',
      '[data-testid="usd-prime-warning-title"]': warned,
      '[data-testid="usd-prime-warning-updating"]': 'updating',
    };
    await expectNotes(page, notes);

    reads.hold();
    const replacedNotes = await watchNotes(page, notes);
    await page.clock.fastForward('00:10');
    await reads.isAsked();
    await page.clock.runFor(1000);
    expect(await replacedNotes()).toEqual({});

    await reads.answer();
    await expect(page.getByTestId('usd-prime-outlook-unchecked')).toHaveCount(0);
    await expect(page.getByTestId('usd-prime-warning-updating')).toHaveCount(0);
    await expect(title(page)).toHaveText(warned);
  });
});

// The page keeps what it read of the timelock, and a node can answer for an older block than the last one it read.
test('a scheduled loss stays in the box while the timelock’s newest events cannot be read, and one cancelled after the block shown still waits', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPoolLongAfterDeploy();
    const loss = await scheduleAdminChange(vault, await writeDownBy('120'), 5 * DAY);
    let isRefused: (read: EventRead) => boolean = () => false;
    await onEventReads(page, (route, read) =>
      read.contract === USD_PRIME.timelock.toLowerCase() && isRefused(read)
        ? route.abort()
        : route.fallback()
    );
    const unchecked = page.getByTestId('usd-prime-outlook-unchecked');
    await page.goto(vaultPath);
    await expect(warning(page)).toBeVisible();
    await expect(unchecked).toHaveCount(0);

    // The node gives the older of the blocks asked again, and not the newer ones, where the loss was scheduled.
    const shown = Number(await publicClient.getBlockNumber()) + 1;
    isRefused = ({ to }) => to === shown;
    await testClient.mine({ blocks: 1 });
    await expectWarnedWhileUnchecked(page, loss);

    isRefused = () => false;
    await onSnapshot(async () => {
      await loss.cancel();
      await expect(warning(page)).toHaveCount(0);
      await expect(unchecked).toHaveCount(0);
      await page.goto('about:blank');
    });

    // The next visit's node has not seen the block the loss was cancelled in.
    isRefused = () => true;
    await page.goto(vaultPath);
    await expectWarnedWhileUnchecked(page, loss);

    // Nor does it say whether it is on the same chain: the block the page asks that of is 64 below the last one read.
    let refusedChecks = 0;
    await page.route(
      (url) => url.origin === new URL(RPC_URL).origin,
      (route) => {
        const { method, params } = route.request().postDataJSON() as {
          method: string;
          params: unknown[];
        };
        if (method !== 'eth_getBlockByNumber' || params[0] !== toHex(shown + 1 - 64)) {
          return route.fallback();
        }
        refusedChecks += 1;
        return route.abort();
      }
    );
    await page.goto(vaultPath);
    await expectWarnedWhileUnchecked(page, loss);
    expect(refusedChecks).toBeGreaterThan(0);
  });
});

// Only the timelock can say whether a change still waits when the blocks that cancelled it have been replaced.
test('after the chain replaces blocks, a loss cancelled only on the old ones still has its box, and a change on both is counted once, while the new ones cannot be read', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPoolLongAfterDeploy();
    const writeDown = await writeDownBy('120');
    const scheduleBoth = async () => {
      await scheduleHarmlessChange(toHex('request minimums', { size: 32 }));
      return scheduleAdminChange(vault, writeDown, 5 * DAY, toHex('write-down', { size: 32 }));
    };
    let replacedHead = 0n;
    await onSnapshot(async () => {
      await testClient.mine({ blocks: 40 });
      const loss = await scheduleBoth();
      await page.goto(vaultPath);
      await expect(warning(page)).toBeVisible();
      await loss.cancel();
      replacedHead = await publicClient.getBlockNumber();
      await expect(warning(page)).toHaveCount(0);
      await expect(changesLine(page)).toContainText('1 admin change is scheduled');
      await expect(page.getByTestId('usd-prime-outlook-unchecked')).toHaveCount(0);
      await page.goto('about:blank');
    });

    // Early enough to be among the older of the blocks asked again, which are all the node gives.
    const loss = await scheduleBoth();
    const head = replacedHead + 1n;
    await testClient.mine({ blocks: Number(head - (await publicClient.getBlockNumber())) });
    let timelockReadsAnswered = 0;
    await onEventReads(page, (route, read) => {
      if (read.contract !== USD_PRIME.timelock.toLowerCase()) return route.fallback();
      if (read.to === Number(head)) return route.abort();
      timelockReadsAnswered += 1;
      return route.fallback();
    });
    await page.goto(vaultPath);
    await expectWarnedWhileUnchecked(page, loss);
    await expect(changesLine(page)).toContainText('1 other admin change is scheduled');
    expect(timelockReadsAnswered).toBeGreaterThan(0);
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
      `If no more is repaid, a loss of 120.00 USDC lands ${await dayOf(loss.readyAt)}`
    );
    await expect(detail(page)).toHaveText(
      'What that does to the share value can’t be worked out while Aave can’t be read.'
    );
  });
});

test('while neither Aave nor the vault’s events can be read, the most a late payment could take is rounded up', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    const deadline = await callIn('400');
    await passTime(Number(deadline - (await now())) + DAY + 3600);
    await bookLossOf('120')();
    await testClient.setCode({ address: USD_PRIME.venue, bytecode: VENUE_THAT_REVERTS });
    await testClient.mine({ blocks: 1 });
    const { counted } = await borrowerPositionOf(borrower);
    const aCent = usdc('0.01');
    expect(counted % aCent).toBeGreaterThan(0n);
    const withoutLatePayment = (amount: string) =>
      `Without the late payment the vault has ${amount} USDC less. What that does to the share value can’t be worked out while Aave can’t be read.`;

    const letEventReadsThrough = await refuseEventReads(page);
    await page.goto(vaultPath);
    await expect(detail(page)).toHaveText(
      withoutLatePayment(`up to ${(Number(counted / aCent + 1n) / 100).toFixed(2)}`)
    );
    letEventReadsThrough();
    await expect(detail(page)).toHaveText(withoutLatePayment('280.00'));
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

    // The second borrower pays late and in full, with its late fee: earnings on a loan that never lost anything, though
    // it was written down to just what it was counted at.
    const second = await lendToSecondBorrower('50');
    await asOperator({
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'makeCall',
      args: [second, usdc('50')],
    });
    await passTime(20 * DAY);
    await writeDownTo(second, (await borrowerPositionOf(second)).counted);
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

    // A loan closed after a write-down loses what was still counted of it. The rest of what is owed is not let go.
    const third = await lendToSecondBorrower('50');
    await writeDownTo(third, usdc('30'));
    await asTimelock({
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'closeBorrower',
      args: [third],
    });
    await expect(rows).toHaveCount(5);
    await expect(whats.nth(0)).toHaveText('Loss: 30.00 USDC');
    await expect(whats.nth(1)).toHaveText('Loss: 20.00 USDC');
  });
});

// The vault takes a late fee as money over what it counted, as it does money back after a loss.
test('debt that was let go is not listed as paid back when a late fee is paid later', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    await bookLossOf('120')();
    await asTimelock({
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'forgive',
      args: [borrower, usdc('119')],
    });
    await asOperator({
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'makeCall',
      args: [borrower, usdc('300')],
    });
    await passTime(8 * DAY);
    await repay(saver, borrower, (await borrowerPositionOf(borrower)).counted + usdc('100'));

    await page.goto(vaultPath);
    await page.getByTestId('vault-info-details').getByText('Expand details').click();
    const whats = page.getByTestId('share-value-move-what');
    await expect(whats).toHaveText([
      // Of the 120 written off, 1 was still owed. The rest of the 100 is the late fee.
      'Paid back after a loss: 1.00 USDC',
      'Debt forgiven: 119.00 USDC',
      'Loss: 120.00 USDC',
    ]);
  });
});

// What a forgiveness leaves counted is in a second event, and says how much of an earlier loss can still come back.
test('a forgiveness whose second event is missing, from the node or from an earlier visit, counts as not read', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    await bookLossOf('120')();
    // A repayment in the same transaction has a second event of its own, which says what is counted after both.
    await sendAs(saver, {
      address: USD_PRIME.usdc,
      abi: erc20Abi,
      functionName: 'transfer',
      args: [USD_PRIME.timelock, usdc('30')],
    });
    await runAdminBatch([
      {
        target: USD_PRIME.usdc,
        data: encodeFunctionData({
          abi: erc20Abi,
          functionName: 'approve',
          args: [vault, usdc('30')],
        }),
      },
      { target: vault, data: vaultCall('forgive', usdc('100')) },
      {
        target: vault,
        data: encodeFunctionData({
          abi: usdPrimeVaultAbi,
          functionName: 'repay',
          args: [borrower, usdc('30')],
        }),
      },
    ]);
    const deadline = await callIn('350');
    await passTime(Number(deadline - (await now())) + DAY + 3600);
    // More blocks than a later visit reads again.
    await testClient.mine({ blocks: 100 });
    // Of the 120 written off, 20 was not let go, so 330 of the 350 that is late is still counted.
    const { shareValue } = await foretold(ONE_SHARE, bookLossOf('330'));
    const { shareValue: atMost } = await foretold(ONE_SHARE, bookLossOf('350'));
    const ifNeverPaid = (words: string) => `If the late payment never comes: share value ${words}`;

    const giveLedgersBack = await onEventReads(page, async (route) => {
      const response = await route.fetch();
      const answer = (await response.json()) as { result: { topics: Hex[] }[] };
      const result = answer.result.filter(
        (_, index, all) => all[index - 1]?.topics[0] !== FORGIVEN_EVENT
      );
      await route.fulfill({ response, json: { ...answer, result } });
    });
    await page.goto(vaultPath);
    await page.getByTestId('vault-info-details').getByText('Expand details').click();
    await expect(page.getByTestId('share-value-moves-unchecked')).toBeVisible();
    await expect(detail(page)).toHaveText(
      ifNeverPaid(atMost.replace('to about', 'to no less than'))
    );

    giveLedgersBack();
    await expect(detail(page)).toHaveText(ifNeverPaid(shareValue));
    await expect(page.getByTestId('share-value-moves-unchecked')).toHaveCount(0);

    // A version of the page that did not ask for the second event kept its scan under a name without the events.
    await page.evaluate((ledgerEvent) => {
      const kept = Object.keys(localStorage).filter((key) => key.includes(':shareValueMoves:'));
      if (kept.length !== 1) throw new Error(`Expected one kept scan, found ${kept.length}.`);
      const record = JSON.parse(localStorage.getItem(kept[0])!) as { logs: { topics: string[] }[] };
      const logs = record.logs.filter(({ topics }) => topics[0] !== ledgerEvent);
      if (logs.length === record.logs.length) throw new Error('The scan kept no second event.');
      localStorage.removeItem(kept[0]);
      localStorage.setItem(
        kept[0].replace(/:shareValueMoves:[A-Za-z+]+:/, ':shareValueMoves:'),
        JSON.stringify({ ...record, logs })
      );
    }, LEDGER_EVENT);
    await page.reload();
    await expect(detail(page)).toHaveText(ifNeverPaid(shareValue));
  });
});

// The page reads the vault's history again at every block, and the first reading can last longer than a block.
test('each reading of the vault’s history starts where the last one got to, whichever block it was for', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPoolLongAfterDeploy();
    const deadline = await callIn('400');
    await passTime(Number(deadline - (await now())) + DAY + 3600);
    await bookLossOf('120')();
    const head = async () => Number(await publicClient.getBlockNumber());
    const mine = async (blocks: number) => {
      await testClient.mine({ blocks });
      return head();
    };
    /** Where the readings up to a block started, which is 63 blocks below the last block kept. */
    const startsOf = (block: number) =>
      new Set(asked.filter(({ to }) => to === block).map(({ from }) => from));
    const startAfter = (block: number) => new Set([block - 63]);

    const asked: EventRead[] = [];
    const slow = new Set<number>();
    const held: (() => void)[] = [];
    await onEventReads(page, async (route, read) => {
      if (read.contract === vault.toLowerCase()) {
        asked.push(read);
        if (slow.has(read.to)) await new Promise<void>((release) => held.push(release));
      }
      await route.fallback();
    });
    const answer = (block: number) => {
      slow.delete(block);
      held.splice(0).forEach((release) => release());
    };
    const { isHeld, letThrough } = await holdTimelockReads(page);
    const updating = page.getByTestId('usd-prime-warning-updating');

    // A newer block arrives while the history of the one shown is still being read.
    const first = await head();
    slow.add(first);
    await page.goto(vaultPath);
    await expect(detail(page)).toContainText('to no less than');
    isHeld.now = true;
    const second = await mine(100);
    await expect(updating).toBeVisible();
    answer(first);
    await expect(detail(page)).toContainText('to about');
    await expect.poll(() => startsOf(second)).toEqual(startAfter(first));
    letThrough();
    await expect(updating).toHaveCount(0);
    await expect(detail(page)).toContainText('to about');

    // A reading left behind for a newer block's is answered only after that one is done.
    const third = second + 100;
    slow.add(third);
    await mine(100);
    await expect(detail(page)).toContainText('to no less than');
    await expect.poll(() => startsOf(third)).toEqual(startAfter(second));
    const fourth = await mine(100);
    await expect(detail(page)).toContainText('to about');
    expect(startsOf(fourth)).toEqual(startAfter(second));
    answer(third);
    await onSnapshot(async () => {
      const fifth = await mine(1);
      await expect.poll(() => startsOf(fifth)).toEqual(startAfter(fourth));
      await expect(detail(page)).toContainText('to about');
      await page.goto('about:blank');
    });

    // The next visit's node is a block behind the last one's.
    asked.length = 0;
    await page.goto(vaultPath);
    await expect(detail(page)).toContainText('to about');
    expect(startsOf(fourth)).toEqual(startAfter(fourth));
    const caughtUp = await mine(1);
    await expect.poll(() => startsOf(caughtUp)).toEqual(startAfter(caughtUp));
  });
});

// A node that takes fewer blocks than the page first asks for is asked for them in smaller ranges.
test('a reading left behind for a newer block’s keeps the ranges that were answered before it', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    const deadline = await callIn('400');
    await passTime(Number(deadline - (await now())) + DAY + 3600);
    await bookLossOf('120')();
    await testClient.mine({ blocks: 300 });

    const asked: EventRead[] = [];
    let answered: EventRead | undefined;
    const held: (() => void)[] = [];
    await onEventReads(page, async (route, read) => {
      if (read.contract !== vault.toLowerCase()) return route.fallback();
      asked.push(read);
      if (read.to - read.from >= 200) {
        const { id } = route.request().postDataJSON() as { id: number };
        const error = { code: -32602, message: 'query exceeds max block range 200' };
        return route.fulfill({ json: { jsonrpc: '2.0', id, error } });
      }
      if (read.from - 1 === answered?.to) {
        await new Promise<void>((release) => held.push(release));
      }
      answered ??= read;
      return route.fallback();
    });

    await page.goto(vaultPath);
    await expect.poll(() => held.length).toBeGreaterThan(0);
    await expect(detail(page)).toContainText('to no less than');
    await testClient.mine({ blocks: 1 });
    const newest = Number(await publicClient.getBlockNumber());
    await expect(detail(page)).toContainText('to about');
    expect(asked.find(({ to }) => to === newest)?.from).toBe(answered!.to - 63);
    held.splice(0).forEach((release) => release());
  });
});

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

test('money paid back after a loss from before the window is given as a plain change too, over the days it was measured', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    await bookLossOf('120')();
    await passTime(5 * DAY);
    const windowStart = await publicClient.getBlock();
    // No block near 30 days back, so the window runs from the one 36 days back.
    await passTime(35 * DAY);
    await repay(saver, borrower, (await borrowerPositionOf(borrower)).counted + usdc('70'));
    await passTime(DAY);
    const change =
      Number(await worthOf(ONE_SHARE)) / Number(await worthOf(ONE_SHARE, windowStart.number)) - 1;
    expect(change).toBeGreaterThan(0.05);

    await page.goto(vaultPath);
    await page.getByTestId('vault-info-details').getByText('Expand details').click();
    await expect(page.getByTestId('usd-prime-past-rate')).toHaveText(
      `+${(change * 100).toFixed(2)}%`
    );
    const investments = page.getByTestId('usd-prime-investments');
    await expect(investments).toContainText(
      'Over the last 36 days. Not a yearly rate, because it includes money paid back after a loss.'
    );
    await expect(investments.getByRole('term').filter({ hasText: '-day' })).toContainText(
      '36-day change'
    );
    await page.getByTestId('usd-prime-past-rate-info').focus();
    await expect(page.getByTestId('usd-prime-past-rate-info-text')).toContainText(
      'changed over the last 36 days.'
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
      'Not a yearly rate, because it has not been checked for a one-time loss.'
    );
    await expect(page.getByTestId('share-value-moves-unchecked')).toBeVisible();
    await expect(page.getByTestId('usd-prime-outlook-unchecked')).toHaveText(
      'Could not check for scheduled losses. Trying again.'
    );
  });
});

// What the page read of a block says nothing of the block that has since taken its place.
test('after the chain replaces blocks whose events were read, they neither make the rate yearly nor put a loss in it until the new ones are read', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    await passTime(40 * DAY);
    await passTime(20 * DAY);
    const pastRate = page.getByTestId('usd-prime-past-rate');
    const investments = page.getByTestId('usd-prime-investments');
    let replacedHead = 0n;
    await onSnapshot(async () => {
      await passTime(5 * DAY);
      await passTime(5 * DAY);
      replacedHead = await publicClient.getBlockNumber();
      await page.goto(vaultPath);
      await page.getByTestId('vault-info-details').getByText('Expand details').click();
      await expect(pastRate).toHaveText(/^\d\.\d\d% a year\s*$/);
      await page.goto('about:blank');
    });

    const openWithEventsUnread = async () => {
      expect(await publicClient.getBlockNumber()).toBe(replacedHead);
      const letEventReadsThrough = await refuseEventReads(page);
      await page.goto(vaultPath);
      await page.getByTestId('vault-info-details').getByText('Expand details').click();
      await expect(pastRate).toHaveText(/^\+\d\.\d\d%\s*$/);
      await expect(investments).toContainText(
        'Not a yearly rate, because it has not been checked for a one-time loss.'
      );
      return letEventReadsThrough;
    };
    const losses = page.getByTestId('share-value-move');
    await onSnapshot(async () => {
      // Small enough that the month's interest still outweighs it, so the share value alone does not give it away.
      await bookLossOf('1')();
      await passTime(10 * DAY);
      const letEventReadsThrough = await openWithEventsUnread();
      letEventReadsThrough();
      await expect(investments).toContainText(
        'Not a yearly rate, because it includes a one-time loss.'
      );
      await expect(losses).toHaveCount(1);
      await page.goto('about:blank');
    });

    // The blocks with the loss are replaced in turn, by ones without it.
    await passTime(5 * DAY);
    await passTime(5 * DAY);
    const letEventReadsThrough = await openWithEventsUnread();
    await expect(page.getByTestId('share-value-moves-unchecked')).toBeVisible();
    await expect(losses).toHaveCount(0);
    letEventReadsThrough();
    await expect(pastRate).toHaveText(/^\d\.\d\d% a year\s*$/);
  });
});
