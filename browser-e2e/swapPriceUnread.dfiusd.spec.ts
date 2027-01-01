import type { Page, Route } from '@playwright/test';

import { world } from './chain';
import { readsSwapQuote } from './failedReads';
import { expect, test } from './test';
import { onContractRead } from './usdPrimeChain';
import { openConnected } from './wallet';

/**
 * What the swap form says when it has no price.
 *
 * Intent: the form blames the pool only when Uniswap's quoter answered and refused the amount. When the read of the
 * price got no answer, it says the price did not load and is being tried again, and it neither marks the amount as
 * wrong nor shows a price.
 *
 * Plain version: a bad connection must not tell someone that their swap is too big for the pool.
 */
const UNREAD = 'couldn’t load the price. retrying.';
const POOL_REFUSES = 'the pool can’t fill this amount. try a smaller one.';
const TOO_LARGE = 'amount is above your balance.';
const PRICED = /^you receive[1-9][\d,]*\.\d\dDFiUSD$/;

type Failure = (route: Route, id: number) => Promise<void>;
const answerWithError =
  (code: number, message: string): Failure =>
  (route, id) =>
    route.fulfill({ json: { jsonrpc: '2.0', id, error: { code, message } } });
const turnedDown = answerWithError(-32000, 'refused by the test');
/** viem reports this code as a revert of the contract, though the contract never ran. */
const nodeBroke = answerWithError(-32603, 'Internal error');
const connectionLost: Failure = (route) => route.abort();

/** Makes the page's reads of a price, and nothing else, fail as told, and counts those that failed. */
const priceReadOf = async (page: Page) => {
  let failure: Failure | undefined;
  let failed = 0;
  await onContractRead(page, world().swapVenue.quoter, '0x', async (route, id) => {
    if (failure == null || !readsSwapQuote(route.request())) return route.fallback();
    await failure(route, id);
    failed += 1;
  });
  return {
    fail: (how: Failure) => void (failure = how),
    answer: () => void (failure = undefined),
    failed: () => failed,
  };
};

const openSwap = async (page: Page) => {
  await openConnected(page, '/dfiusd', world().holder);
  const screen = page.getByRole('region', { name: 'swap, mint and redeem' });
  const payWith = screen.getByRole('combobox', { name: 'pay with' });
  const coin = payWith.locator('option', { hasText: 'mUSDC' });
  await payWith.selectOption((await coin.getAttribute('value'))!);
  return {
    amount: screen.getByRole('textbox', { name: 'you pay' }),
    received: screen.getByText('you receive', { exact: true }).locator('..'),
    note: screen.getByRole('alert'),
    review: screen.getByRole('button', { name: 'review swap' }),
    back: screen.getByRole('button', { name: 'back' }),
    reviewedAmount: screen.getByText(/^≈ [\d,.]+ DFiUSD$/),
  };
};

const expectUnread = async ({
  amount,
  received,
  note,
  review,
}: Awaited<ReturnType<typeof openSwap>>) => {
  await expect(note).toHaveText(UNREAD);
  await expect(received).toHaveText('you receive-DFiUSD');
  await expect(amount).toHaveAttribute('aria-invalid', 'false');
  await expect(review).toBeDisabled();
};

test('a price that did not load is said not to have loaded, however the read failed, until it does', async ({
  page,
}) => {
  const priceRead = await priceReadOf(page);
  const swap = await openSwap(page);
  for (const [amount, failure] of [
    ['1000', turnedDown],
    ['1001', nodeBroke],
    ['1002', connectionLost],
  ] as const) {
    priceRead.fail(failure);
    await swap.amount.fill(amount);
    await expectUnread(swap);
  }

  priceRead.answer();
  await expect(swap.received).toHaveText(PRICED);
  await expect(swap.note).toHaveCount(0);
  await expect(swap.review).toBeEnabled();
});

test('a price that cannot be refreshed is not shown as current, and a review already open keeps its amount', async ({
  page,
}) => {
  const priceRead = await priceReadOf(page);
  const swap = await openSwap(page);
  await swap.amount.fill('1000');
  await expect(swap.received).toHaveText(PRICED);
  await swap.review.click();
  const reviewed = (await swap.reviewedAmount.textContent())!;

  priceRead.fail(turnedDown);
  // The first try and React Query's three more, after which the refresh has failed.
  await expect.poll(priceRead.failed, { timeout: 60_000 }).toBeGreaterThanOrEqual(4);
  await expect(swap.reviewedAmount).toHaveText(reviewed);
  await swap.back.click();
  await expectUnread(swap);
});

test('an amount typed again after its price did not load is never said to be too much for the pool', async ({
  page,
}) => {
  const priceRead = await priceReadOf(page);
  const swap = await openSwap(page);
  priceRead.fail(turnedDown);
  await swap.amount.fill('1000');
  await expectUnread(swap);
  await swap.amount.fill('1001');
  await expectUnread(swap);

  const failedBefore = priceRead.failed();
  await swap.amount.fill('1000');
  await expect.poll(priceRead.failed).toBeGreaterThan(failedBefore);
  // Its first try has failed and the others are running.
  await expect(swap.note).toHaveCount(0);
  await expect(swap.received).toHaveText('you receive…DFiUSD');
  await expectUnread(swap);
});

for (const { reason, amount } of [
  { reason: 'the quoter refuses', amount: `1${'0'.repeat(31)}` },
  { reason: 'is too large for the quoter to be asked', amount: `1${'0'.repeat(40)}` },
]) {
  test(`an amount that ${reason} is said to be more than the pool can fill`, async ({ page }) => {
    const swap = await openSwap(page);
    await swap.amount.fill(amount);
    await expect(swap.note).toHaveText(POOL_REFUSES);
    await expect(swap.amount).toHaveAttribute('aria-invalid', 'true');
    await expect(swap.review).toBeDisabled();
  });
}

test('an amount above the balance is said to be so while the price is unread', async ({ page }) => {
  const priceRead = await priceReadOf(page);
  const swap = await openSwap(page);
  priceRead.fail(turnedDown);
  await swap.amount.fill('999999999999');
  await expect(swap.received).toHaveText('you receive-DFiUSD');
  await expect(swap.note).toHaveText(TOO_LARGE);
  await expect(swap.amount).toHaveAttribute('aria-invalid', 'true');
});
