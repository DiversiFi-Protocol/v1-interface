import type { Locator, Page, Request } from '@playwright/test';
import { encodeFunctionData, getAbiItem, toFunctionSelector } from 'viem';

import { usdPrimeLensAbi } from '../src/abi/usdPrimeLens';
import { usdPrimeVaultAbi } from '../src/abi/usdPrimeVault';
import { ACCOUNTS, onSnapshot, publicClient, RPC_URL, testClient, USD_PRIME } from './chain';
import {
  callsFunction,
  expectNotes,
  readsOneBlock,
  serviceBehind,
  watchNotes,
} from './failedReads';
import { expect, test } from './test';
import {
  borrowerPositionOf,
  giveShares,
  investPool,
  passTime,
  scheduleAdminChange,
  usdc,
} from './usdPrimeChain';
import { connectWallet, installWallet, moveWalletToAccount, openConnected } from './wallet';

/**
 * What the USD Prime page, and its row on the Account page, say while the chain does not answer.
 *
 * Intent: a note that something did not load stays up until a read answers, rather than going each time the page asks
 * again.
 *
 * Plain version: when the page cannot get its data, the message saying so must stay on the screen until the data
 * arrives, without blinking.
 */
const vault = USD_PRIME.vault;
const vaultPath = `/vaults/${vault}`;
const holder = ACCOUNTS.whitelistedDepositor;
const otherAccount = ACCOUNTS.screenedDepositor;

const UNANSWERED_PAGE = '[data-testid="vault-page-unreadable"]';
const ACCOUNT_ROW = '[data-testid="account-vault"]';

const LENS_INVESTMENTS = toFunctionSelector(
  getAbiItem({ abi: usdPrimeLensAbi, name: 'investments' })
);
const QUOTE_DEPOSIT_FEE = toFunctionSelector(
  getAbiItem({ abi: usdPrimeLensAbi, name: 'quoteDepositFee' })
);
const QUOTE_REDEEM_FEE = toFunctionSelector(
  getAbiItem({ abi: usdPrimeVaultAbi, name: 'quoteRedeemFee' })
);

test('that the vault did not answer stays said on its page while it is asked again, until it answers', async ({
  page,
}) => {
  const chain = await serviceBehind(page);
  chain.refuse();
  await page.clock.install();
  await page.goto(vaultPath);
  const note = {
    [UNANSWERED_PAGE]: 'This vault did not answer. Its figures and actions will show when it does.',
  };
  await expectNotes(page, note);

  chain.hold();
  const replacedNotes = await watchNotes(page, note);
  await page.clock.fastForward('00:10');
  await chain.isAsked();
  await page.clock.runFor(1000);
  expect(await replacedNotes()).toEqual({});

  await chain.answer();
  await expect(page.getByTestId('vault-page-share-price')).toContainText('USDC');
  await expect(page.getByTestId('vault-page-unreadable')).toHaveCount(0);
});

/** Has the chain answer the page that no address holds code, until `deploy` is called. */
const withoutContracts = async (page: Page) => {
  let isDeployed = false;
  await page.route(
    ({ origin }) => origin === new URL(RPC_URL).origin,
    (route) => {
      const { id, method } = route.request().postDataJSON() as { id: number; method: string };
      return isDeployed || method !== 'eth_getCode'
        ? route.fallback()
        : route.fulfill({ json: { jsonrpc: '2.0', id, result: '0x' } });
    }
  );
  return {
    deploy: () => {
      isDeployed = true;
    },
  };
};

/**
 * How far right the element's text is drawn. Not its box or the page's scroll width: text can run past both without
 * either growing.
 */
const drawnTextRight = (element: Locator) =>
  element.evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return Math.max(...[...range.getClientRects()].map((rect) => rect.right));
  });

test('on a phone, the page of an address with no contract shows the whole address inside the window', async ({
  page,
}) => {
  await withoutContracts(page);
  const line = page.getByTestId('vault-page-unreadable');
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(vaultPath);
    await expect(line).toHaveText(`There is no contract at ${vault} on this network.`);
    expect(
      await drawnTextRight(line),
      `right edge of the line at ${width} wide`
    ).toBeLessThanOrEqual(width);
  }
});

test('on a phone, the Account page’s row of an address with no contract shows the whole address inside its box', async ({
  page,
}) => {
  await withoutContracts(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openConnected(page, '/account', holder);
  const row = page.getByTestId('account-vault');
  const line = row.getByText(`There is no contract at ${vault} on this network.`, { exact: true });
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(line).toBeVisible();
    const rowRight = await row.evaluate((element) => element.getBoundingClientRect().right);
    expect(rowRight, `right edge of the row at ${width} wide`).toBeLessThanOrEqual(width);
    expect(
      await drawnTextRight(line),
      `right edge of the line at ${width} wide`
    ).toBeLessThanOrEqual(rowRight);
  }
});

test('that no contract is at the vault’s address stays said on the Account page while it is asked again', async ({
  page,
}) => {
  const contracts = await withoutContracts(page);
  const chain = await serviceBehind(page);
  await page.clock.install();
  await openConnected(page, '/account', holder);
  const note = { [ACCOUNT_ROW]: `There is no contract at ${vault} on this network.` };
  await expectNotes(page, note);

  chain.hold();
  const replacedNotes = await watchNotes(page, note);
  await page.clock.fastForward('00:10');
  await chain.isAsked();
  await page.clock.runFor(1000);
  expect(await replacedNotes()).toEqual({});

  contracts.deploy();
  await chain.answer();
  await expect(page.getByTestId('account-vault-share-value')).toContainText('USDC');
  await expect(page.getByTestId('account-vault')).not.toContainText('There is no contract');
});

/** The line that says the page could not look for losses, which stands where a warning would. */
const LOSSES_UNCHECKED = {
  '[data-testid="usd-prime-outlook-unchecked"]':
    'Could not check for late loans or scheduled losses. Trying again.',
};

// From `docs/decisions/2026-12-14-usd-prime-page-warns-savers-before-a-loss.md`: a failed check that shows nothing looks
// the same as no warning, so every failed read says so, and a check still under way is tagged.
test('when the wallet moves to an account that cannot be read, the vault page keeps its figures, and says that they are the last ones read and that losses could not be checked for, until each is read', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    const { counted } = await borrowerPositionOf(USD_PRIME.borrowerId);
    await scheduleAdminChange(
      vault,
      encodeFunctionData({
        abi: usdPrimeVaultAbi,
        functionName: 'writeDown',
        args: [USD_PRIME.borrowerId, counted - usdc('120')],
      }),
      5 * 86_400
    );
    const lossReads = await serviceBehind(page, { picks: readsOneBlock });
    const chain = await serviceBehind(page);
    await page.clock.install();
    await openConnected(page, vaultPath, holder);
    const position = page.getByTestId('vault-page-position');
    const lossWarning = page.getByTestId('usd-prime-warning');
    await expect(position).toContainText('USDC');
    await expect(lossWarning).toBeVisible();

    chain.refuse();
    await moveWalletToAccount(page, otherAccount);
    await expect(page.getByTestId('vault-outlook-updating')).toBeVisible();
    const notes = {
      [UNANSWERED_PAGE]:
        'The latest read did not finish. Showing the figures from the block below.',
      '[data-testid="vault-page-share-price"]': 'USDC',
      '[data-testid="vault-page-position"]': '-',
      ...LOSSES_UNCHECKED,
    };
    await expectNotes(page, notes);
    // Its amounts were the other account's.
    await expect(lossWarning).toHaveCount(0);

    chain.hold();
    const replacedNotes = await watchNotes(page, notes);
    const replacedLossNote = await watchNotes(page, LOSSES_UNCHECKED);
    await page.clock.fastForward('00:10');
    await chain.isAsked();
    await page.clock.runFor(1000);
    expect(await replacedNotes()).toEqual({});

    // The account's figures come first, and the losses are looked for at their block.
    lossReads.hold();
    await chain.answer();
    await expect(position).toContainText('0.00');
    await expect(page.locator(UNANSWERED_PAGE)).toHaveCount(0);
    await lossReads.isAsked();
    await page.clock.runFor(1000);
    expect(await replacedLossNote()).toEqual({});

    await lossReads.answer();
    await expect(lossWarning).toBeVisible();
    await expect(page.getByTestId('usd-prime-outlook-unchecked')).toHaveCount(0);
  });
});

test('when the wallet moves to an account that cannot be read, the Account page says the vault did not answer, until it does', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await giveShares(holder, '300');
    const chain = await serviceBehind(page);
    await page.clock.install();
    await openConnected(page, '/account', holder);
    const shares = page.getByTestId('account-vault-shares');
    await expect(shares).toContainText('29');

    chain.refuse();
    await moveWalletToAccount(page, otherAccount);
    const said = 'This vault did not answer. Its figures will show when it does.';
    const notes = { [ACCOUNT_ROW]: said, '[data-testid="account-vault-shares"]': '-' };
    await expectNotes(page, notes);

    chain.hold();
    const replacedNotes = await watchNotes(page, notes);
    await page.clock.fastForward('00:10');
    await chain.isAsked();
    await page.clock.runFor(1000);
    expect(await replacedNotes()).toEqual({});

    await chain.answer();
    await expect(shares).toContainText('0.00');
    await expect(page.getByText(said)).toHaveCount(0);
  });
});

test('what could not be read at the block shown stays said while it is asked again, at that block and at the next one', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    const reads = await serviceBehind(page, {
      picks: (request) => readsOneBlock(request) || callsFunction(request, LENS_INVESTMENTS),
    });
    reads.refuse();
    await page.clock.install();
    await page.goto(vaultPath);
    await page.getByTestId('vault-info-details').getByText('Expand details').click();
    const notes = {
      ...LOSSES_UNCHECKED,
      '[data-testid="vault-page-rate"]': 'Could not read',
      '[data-testid="usd-prime-investments"]': 'Could not read the investments.',
      '[data-testid="usd-prime-past-rate"]': 'Could not measure',
      '[data-testid="share-value-moves-unchecked"]':
        'Could not read all of the vault’s history, so a change may be missing. Trying again.',
    };
    await expectNotes(page, notes);

    reads.hold();
    const replacedNotes = await watchNotes(page, notes);
    await page.clock.fastForward('05:00');
    await reads.isAsked();
    await page.clock.runFor(1000);
    await testClient.mine({ blocks: 1 });
    await page.clock.fastForward('00:10');
    const newestBlock = await publicClient.getBlockNumber();
    await expect(page.getByTestId('vault-snapshot-block')).toHaveText(
      `BLOCK ${newestBlock.toLocaleString('en')}`
    );
    await page.clock.runFor(1000);
    expect(await replacedNotes()).toEqual({});

    await reads.answer();
    await page.clock.fastForward('05:00');
    await expect(page.getByTestId('vault-page-rate')).toContainText('% a year');
    await expect(page.getByTestId('usd-prime-pie-total')).toContainText('USDC');
    // Too young a vault for a rate, which a chain that no longer holds its early blocks words another way.
    await expect(page.getByTestId('usd-prime-past-rate')).toContainText('Not measurable');
    await expect(page.getByTestId('share-value-moves-none')).toBeVisible();
    await expect(page.getByTestId('usd-prime-outlook-unchecked')).toHaveCount(0);
  });
});

/** A form's line for what keeps its button off. */
const blockerOf = (form: 'deposit' | 'withdrawal') => `[data-testid="usd-prime-${form}-blocker"]`;

test('that a request’s fees could not be quoted stays said while they are asked for again, until they are quoted', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    await giveShares(otherAccount, '300');
    const isFeeQuote = (request: Request) =>
      callsFunction(request, QUOTE_DEPOSIT_FEE) || callsFunction(request, QUOTE_REDEEM_FEE);
    const quotes = await serviceBehind(page, { picks: isFeeQuote });
    await page.clock.install();
    await openConnected(page, vaultPath, otherAccount);
    const type = (form: 'deposit' | 'withdrawal', amount: string) =>
      page.getByTestId(`usd-prime-${form}-amount`).fill(amount);
    quotes.refuse();
    await type('deposit', '500');
    await type('withdrawal', '150');
    const notes = {
      [blockerOf('deposit')]: 'The vault did not quote the fees for this amount.',
      [blockerOf('withdrawal')]: 'The vault did not quote the fees for this amount.',
    };
    await expectNotes(page, notes);

    quotes.hold();
    const replacedNotes = await watchNotes(page, notes);
    await page.clock.fastForward('00:05');
    await quotes.isAsked();
    await page.clock.runFor(1000);
    // A day's interest: the withdrawal's screening fee, kept in shares, is fewer of them, so its quote is a new read.
    await passTime(86_400);
    await page.clock.fastForward('00:10');
    const newestBlock = await publicClient.getBlockNumber();
    await expect(page.getByTestId('vault-snapshot-block')).toHaveText(
      `BLOCK ${newestBlock.toLocaleString('en')}`
    );
    await page.clock.runFor(1000);
    expect(await replacedNotes()).toEqual({});

    // Another amount has not failed yet.
    await type('deposit', '600');
    await expect(page.locator(blockerOf('deposit'))).toHaveText(
      'Reading the fees for this amount from the vault.'
    );

    await quotes.answer();
    await page.clock.fastForward('00:05');
    for (const form of ['deposit', 'withdrawal'] as const) {
      await expect(page.locator(blockerOf(form))).toHaveCount(0);
      await expect(page.getByTestId(`usd-prime-${form}-expected-fee`)).toContainText('USDC');
      await expect(page.getByTestId(`usd-prime-${form}-submit`)).toBeEnabled();
    }
  });
});

// Intent: docs/decisions/2026-12-28-usd-prime-forms-keep-what-was-typed-when-a-wallet-connects.md.
test('what was typed before a wallet connects stays in both request forms while that wallet cannot be read, until it is', async ({
  page,
}) => {
  const chain = await serviceBehind(page);
  await page.clock.install();
  await installWallet(page, otherAccount);
  await page.goto(vaultPath);
  const amounts = { deposit: '1000', withdrawal: '500' };
  const expectAmountsKept = async () => {
    for (const form of ['deposit', 'withdrawal'] as const) {
      await expect(page.getByTestId(`usd-prime-${form}-amount`)).toHaveValue(amounts[form]);
    }
  };
  for (const form of ['deposit', 'withdrawal'] as const) {
    await page.getByTestId(`usd-prime-${form}-amount`).fill(amounts[form]);
  }

  chain.refuse();
  await connectWallet(page, otherAccount);
  await expectNotes(page, {
    [UNANSWERED_PAGE]: 'The latest read did not finish. Showing the figures from the block below.',
    [blockerOf('deposit')]: 'Reading this wallet’s balance.',
    [blockerOf('withdrawal')]: 'Reading this wallet’s balance.',
  });
  await expectAmountsKept();
  await expect(page.getByTestId('usd-prime-deposit-submit')).toBeDisabled();
  await expect(page.getByTestId('usd-prime-withdrawal-submit')).toBeDisabled();

  await chain.answer();
  await page.clock.fastForward('00:10');
  await expect(page.getByTestId('usd-prime-actions')).toHaveAttribute('data-route', 'screened');
  await expect(page.locator(UNANSWERED_PAGE)).toHaveCount(0);
  await expectAmountsKept();
  await expect(page.getByTestId('usd-prime-deposit-submit')).toBeEnabled();
});
