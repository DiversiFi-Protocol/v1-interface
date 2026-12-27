import type { Request } from '@playwright/test';
import { getAbiItem, toFunctionSelector } from 'viem';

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
import { giveShares, investPool, passTime } from './usdPrimeChain';
import { moveWalletToAccount, openConnected } from './wallet';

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

test('that no contract is at the vault’s address stays said on the Account page while it is asked again', async ({
  page,
}) => {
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

  isDeployed = true;
  await chain.answer();
  await expect(page.getByTestId('account-vault-share-value')).toContainText('USDC');
  await expect(page.getByTestId('account-vault')).not.toContainText('There is no contract');
});

for (const { place, path, said, shown } of [
  {
    place: 'the vault page keeps its figures and says they are the last ones read',
    path: vaultPath,
    said: 'The latest read did not finish. Showing the figures from the block below.',
    shown: {
      '[data-testid="vault-page-share-price"]': 'USDC',
      '[data-testid="vault-page-position"]': '-',
    },
  },
  {
    place: 'the Account page says the vault did not answer',
    path: '/account',
    said: 'This vault did not answer. Its figures will show when it does.',
    shown: {
      '[data-testid="account-vault-shares"]': '-',
    },
  },
]) {
  test(`when the wallet moves to an account that cannot be read, ${place}, until it is read`, async ({
    page,
  }) => {
    await onSnapshot(async () => {
      await giveShares(holder, '300');
      const chain = await serviceBehind(page);
      await page.clock.install();
      await openConnected(page, path, holder);
      const held = page.getByTestId(
        path === vaultPath ? 'vault-page-position' : 'account-vault-shares'
      );
      await expect(held).toContainText('29');

      chain.refuse();
      await moveWalletToAccount(page, otherAccount);
      const notes = { [path === vaultPath ? UNANSWERED_PAGE : ACCOUNT_ROW]: said, ...shown };
      await expectNotes(page, notes);

      chain.hold();
      const replacedNotes = await watchNotes(page, notes);
      await page.clock.fastForward('00:10');
      await chain.isAsked();
      await page.clock.runFor(1000);
      expect(await replacedNotes()).toEqual({});

      await chain.answer();
      await expect(held).toContainText('0.00');
      await expect(page.getByText(said)).toHaveCount(0);
    });
  });
}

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
      '[data-testid="usd-prime-outlook-unchecked"]':
        'Could not check for late loans or scheduled losses. Trying again.',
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
