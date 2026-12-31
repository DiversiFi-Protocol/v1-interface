import type { Page, Request } from '@playwright/test';
import {
  type Abi,
  type Address,
  createWalletClient,
  decodeFunctionData,
  erc20Abi,
  type Hex,
  http,
  maxUint256,
  parseAbi,
  parseUnits,
  toFunctionSelector,
} from 'viem';
import { hardhat } from 'viem/chains';

import { mintBurnRouterAbi } from '../src/abi/mintBurnRouter';
import {
  balanceOf,
  onSnapshot,
  publicClient,
  RPC_URL,
  sendAs,
  succeeded,
  testClient,
  waitForUnminedTransaction,
  withMiningPaused,
  world,
} from './chain';
import {
  swapScreenOf,
  tryAgain,
  WHAT_HAPPENED,
  walletRequests,
  whatHappened,
} from './dfiusdScreen';
import { callsFunction, serviceBehind, watchNotes } from './failedReads';
import { expect, test } from './test';
import { failTransactionAfter, openConnected, rejectNextTransaction } from './wallet';

/*
 * Minting and redeeming DFiUSD on the v2 reserve manager while its basket moves. Intent: after a mint or redemption
 * does not go through because the basket moved past its 1% limit, trying again uses limits from amounts the person has
 * been shown since (docs/decisions/2026-12-31-trying-a-mint-or-redemption-again-takes-new-amounts.md).
 *
 * Every expected amount is the router's own answer to the same request, read from the chain.
 */
const {
  admin,
  holder: visitor,
  secondHolder: otherHolder,
  indexToken,
  mintBurnRouter,
  reserveManager,
  tokens,
} = world();
const COINS = [
  { symbol: 'mUSDC', address: tokens.mUSDC, decimals: 6 },
  { symbol: 'mUSDT', address: tokens.mUSDT, decimals: 6 },
  { symbol: 'mDAI', address: tokens.mDAI, decimals: 18 },
];
const AMOUNT = parseUnits('1000', 18);

const reserveAbi = parseAbi([
  'struct AssetParams { address assetAddress; uint88 targetAllocationQ88; uint8 decimals; }',
  'function setTargetAssetParams(AssetParams[] params)',
]);

type Kind = 'mint' | 'redemption';
type Amounts = readonly { assetAddress: Address; amount: bigint }[];

/** What the router would take for a mint now, or pay the visitor, who lets it spend their DFiUSD, for a redemption. */
const previewOf = async (kind: Kind): Promise<Amounts> => {
  if (kind === 'mint') {
    return publicClient.readContract({
      address: mintBurnRouter,
      abi: mintBurnRouterAbi,
      functionName: 'previewMint',
      args: [AMOUNT],
    });
  }
  const { result } = await publicClient.simulateContract({
    address: mintBurnRouter,
    abi: mintBurnRouterAbi,
    functionName: 'burn',
    args: [AMOUNT, false, [], maxUint256],
    account: visitor,
  });
  return result;
};

/** The review's row for each coin, holding these amounts to the cent. */
const rowsOf = (amounts: Amounts) =>
  COINS.map(({ symbol, address, decimals }) => {
    const { amount } = amounts.find(({ assetAddress }) => assetAddress === address)!;
    const shown = (Number(amount) / 10 ** decimals).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return `${symbol}${shown}`;
  });
const NOT_READ_YET = COINS.map(({ symbol }) => `${symbol}…`);
const reviewRows = (page: Page) => page.getByTestId('dfiusd-review-coins').locator(':scope > div');

/** The limits 1% away from `amounts` that a request may be sent with, each rounded away from the amount. */
const limitsFrom = (kind: Kind, amounts: Amounts) =>
  amounts.map(({ assetAddress, amount }) => ({
    assetAddress,
    amount: kind === 'mint' ? (amount * 101n + 99n) / 100n : (amount * 99n) / 100n,
  }));

const limitsSentIn = async (hash: Hex) => {
  const { input } = await publicClient.getTransaction({ hash });
  const { functionName, args } = decodeFunctionData({ abi: mintBurnRouterAbi, data: input });
  if (functionName === 'mint') return args[1];
  if (functionName === 'burn') return args[2];
  throw new Error(`the page sent ${functionName}`);
};

const letRouterSpend = async (account: Address) => {
  for (const token of [...COINS.map(({ address }) => address), indexToken]) {
    await sendAs(account, {
      address: token,
      abi: erc20Abi,
      functionName: 'approve',
      args: [mintBurnRouter, maxUint256],
    });
  }
};

/** Sends a call without waiting for it, with a tip that puts it ahead of the page's own in the next block. */
const sendAhead = (
  account: Address,
  tipInGwei: bigint,
  call: { address: Address; abi: Abi; functionName: string; args: readonly unknown[] }
) =>
  createWalletClient({ account, chain: hardhat, transport: http(RPC_URL) }).writeContract({
    ...call,
    gas: 3_000_000n,
    maxPriorityFeePerGas: tipInGwei * 10n ** 9n,
    maxFeePerGas: 200n * 10n ** 9n,
  });

/**
 * Moves the basket by far more than 1%: its targets go from 40, 35 and 25 percent to 30, 35 and 35, which changes what
 * a mint takes, and another holder mints 500,000 at them, which changes what a redemption pays.
 */
const moveBasket = async () => {
  const everything = 2n ** 88n - 1n;
  const thirty = (everything * 30n) / 100n;
  const thirtyFive = (everything * 35n) / 100n;
  const shares = [thirty, thirtyFive, everything - thirty - thirtyFive];
  const targets = COINS.map(({ address, decimals }, index) => ({
    assetAddress: address,
    targetAllocationQ88: shares[index],
    decimals,
  }));
  return [
    await sendAhead(admin, 60n, {
      address: reserveManager,
      abi: reserveAbi,
      functionName: 'setTargetAssetParams',
      args: [targets],
    }),
    await sendAhead(otherHolder, 50n, {
      address: mintBurnRouter,
      abi: mintBurnRouterAbi,
      functionName: 'mint',
      args: [parseUnits('500000', 18), [], maxUint256],
    }),
  ];
};

/** Types 1,000 DFiUSD to mint or redeem, and opens the review. */
const reviewRequest = async (page: Page, kind: Kind) => {
  const screen = swapScreenOf(page);
  await screen.getByRole('tab', { name: 'mint & redeem' }).click();
  if (kind === 'redemption') await screen.getByRole('button', { name: 'switch to redeem' }).click();
  await screen
    .getByRole('textbox', { name: kind === 'mint' ? 'value to add' : 'you give' })
    .fill('1000');
  await screen
    .getByRole('button', { name: kind === 'mint' ? 'review mint' : 'review redeem' })
    .click();
};

const openReview = async (page: Page, kind: Kind) => {
  await openConnected(page, '/dfiusd', visitor);
  await reviewRequest(page, kind);
};

/** Has the basket move ahead of the visitor's waiting request in one block, which refuses that request. */
const refuseBehindMovedBasket = async () => {
  const request = await waitForUnminedTransaction(visitor, mintBurnRouter);
  const moves = await moveBasket();
  await testClient.mine({ blocks: 1 });
  for (const move of moves) expect(await succeeded(move)).toBe(true);
  expect(await succeeded(request)).toBe(false);
  return request;
};

const confirm = (page: Page) =>
  swapScreenOf(page).getByRole('button', { name: 'confirm', exact: true }).click();

test('a mint refused because the basket moved is tried again at the new deposits the review shows', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await letRouterSpend(otherHolder);
    const heldBefore = await balanceOf(indexToken, visitor);
    const firstDeposits = await previewOf('mint');

    await openReview(page, 'mint');
    await expect(reviewRows(page)).toHaveText(rowsOf(firstDeposits));
    await expect(walletRequests(page)).toHaveText('approve + approve + approve + mint');
    const refused = await withMiningPaused(async () => {
      await confirm(page);
      for (const { address } of COINS) {
        await waitForUnminedTransaction(visitor, address);
        await testClient.mine({ blocks: 1 });
      }
      return refuseBehindMovedBasket();
    });
    expect(await limitsSentIn(refused)).toEqual(limitsFrom('mint', firstDeposits));

    await expect(whatHappened(page)).toHaveText(
      'the mint didn’t go through. check the new amounts, then try again.'
    );
    const newDeposits = await previewOf('mint');
    expect(rowsOf(newDeposits)).not.toEqual(rowsOf(firstDeposits));
    await expect(reviewRows(page)).toHaveText(rowsOf(newDeposits));
    await expect(walletRequests(page)).toHaveText('mint');

    const second = await withMiningPaused(async () => {
      await tryAgain(page).click();
      const request = await waitForUnminedTransaction(visitor, mintBurnRouter);
      await testClient.mine({ blocks: 1 });
      return request;
    });
    await expect(swapScreenOf(page).getByText('mint confirmed.')).toBeVisible();
    expect(await limitsSentIn(second)).toEqual(limitsFrom('mint', newDeposits));
    expect(await balanceOf(indexToken, visitor)).toBe(heldBefore + AMOUNT);
  });
});

test('a redemption refused because the basket moved is tried again at the new payouts the review shows', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await letRouterSpend(visitor);
    await letRouterSpend(otherHolder);
    const heldBefore = await balanceOf(indexToken, visitor);
    const firstPayouts = await previewOf('redemption');

    await openReview(page, 'redemption');
    await expect(reviewRows(page)).toHaveText(rowsOf(firstPayouts));
    const refused = await withMiningPaused(async () => {
      await confirm(page);
      return refuseBehindMovedBasket();
    });
    expect(await limitsSentIn(refused)).toEqual(limitsFrom('redemption', firstPayouts));

    await expect(whatHappened(page)).toHaveText(
      'the redemption didn’t go through. check the new amounts, then try again.'
    );
    const newPayouts = await previewOf('redemption');
    expect(rowsOf(newPayouts)).not.toEqual(rowsOf(firstPayouts));
    await expect(reviewRows(page)).toHaveText(rowsOf(newPayouts));
    await expect(walletRequests(page)).toHaveText('redeem');

    const second = await withMiningPaused(async () => {
      await tryAgain(page).click();
      const request = await waitForUnminedTransaction(visitor, mintBurnRouter);
      await testClient.mine({ blocks: 1 });
      return request;
    });
    await expect(swapScreenOf(page).getByText('redemption confirmed.')).toBeVisible();
    expect(await limitsSentIn(second)).toEqual(limitsFrom('redemption', newPayouts));
    expect(await balanceOf(indexToken, visitor)).toBe(heldBefore - AMOUNT);
  });
});

// Intent, from the review of the change above: the new amounts can take more of a coin than the wallet holds, and then
// trying again could only fail.
test('the review offers no mint that takes more of a coin than the wallet holds', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await letRouterSpend(visitor);
    await letRouterSpend(otherHolder);
    const sendDai = (from: Address, to: Address, amount: bigint) =>
      sendAs(from, {
        address: tokens.mDAI,
        abi: erc20Abi,
        functionName: 'transfer',
        args: [to, amount],
      });
    const confirmButton = swapScreenOf(page).getByRole('button', { name: 'confirm', exact: true });

    await openReview(page, 'mint');
    await expect(confirmButton).toBeEnabled();
    // The mint takes 250.25 mDAI, and 350.35 once the basket has moved.
    const held = await balanceOf(tokens.mDAI, visitor);
    await sendDai(visitor, otherHolder, held - parseUnits('200', 18));
    await expect(whatHappened(page)).toHaveText('amount is above your balance.');
    await expect(confirmButton).toBeDisabled();
    await sendDai(otherHolder, visitor, parseUnits('100', 18));
    await expect(confirmButton).toBeEnabled();

    await withMiningPaused(async () => {
      await confirm(page);
      await refuseBehindMovedBasket();
    });
    await expect(whatHappened(page)).toHaveText(
      'the mint didn’t go through. amount is above your balance.'
    );
    await expect(reviewRows(page)).toHaveText(rowsOf(await previewOf('mint')));
    await expect(tryAgain(page)).toBeDisabled();

    await sendDai(otherHolder, visitor, parseUnits('100', 18));
    await expect(whatHappened(page)).toHaveText(
      'the mint didn’t go through. check the new amounts, then try again.'
    );
    await expect(tryAgain(page)).toBeEnabled();
  });
});

/** The page's reads of a figure each request's amounts are worked out from, for a test to refuse or hold. */
const FIGURE_READ: Record<Kind, Hex> = {
  mint: toFunctionSelector('getCompoundingMintFeeQ96()'),
  redemption: toFunctionSelector('getAvailableReservesScaled()'),
};

for (const kind of ['mint', 'redemption'] as const) {
  test(`after a ${kind} stopped, nothing can be sent until the new amounts show`, async ({
    page,
  }) => {
    await onSnapshot(async () => {
      await letRouterSpend(visitor);
      await letRouterSpend(otherHolder);
      await openReview(page, kind);
      await expect(reviewRows(page)).toHaveText(rowsOf(await previewOf(kind)));
      const figure = await serviceBehind(page, {
        picks: (request: Request) => callsFunction(request, FIGURE_READ[kind]),
      });
      figure.hold();
      await rejectNextTransaction(page);
      await confirm(page);

      const declined = 'you rejected the request in your wallet. nothing was sent.';
      await expect(whatHappened(page)).toHaveText(`${declined} getting new amounts…`);
      await expect(reviewRows(page)).toHaveText(NOT_READ_YET);
      await expect(tryAgain(page)).toBeDisabled();

      figure.refuse();
      await figure.dropHeld();
      const notReadYet = `${declined} new amounts could not be read yet.`;
      await expect(whatHappened(page)).toHaveText(notReadYet);
      // The page asks again by itself, and the note has to hold meanwhile (docs/reference/shell.md, "When a read fails").
      figure.hold();
      const replacedNotes = await watchNotes(page, { [WHAT_HAPPENED]: notReadYet });
      await figure.isAsked();
      await expect(reviewRows(page)).toHaveText(NOT_READ_YET);
      await expect(tryAgain(page)).toBeDisabled();
      expect(await replacedNotes()).toEqual({});

      for (const move of await moveBasket()) expect(await succeeded(move)).toBe(true);
      await figure.answer();
      await expect(reviewRows(page)).toHaveText(rowsOf(await previewOf(kind)));
      await expect(whatHappened(page)).toHaveText(
        `${declined} check the new amounts, then try again.`
      );
      await expect(tryAgain(page)).toBeEnabled();
    });
  });
}

test('a redemption refused after the person left the page leaves no old amounts behind', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await letRouterSpend(visitor);
    await letRouterSpend(otherHolder);

    await openReview(page, 'redemption');
    await withMiningPaused(async () => {
      await confirm(page);
      await waitForUnminedTransaction(visitor, mintBurnRouter);
      await page.getByTestId('account-block').click();
      await expect(page.getByTestId('account-page')).toBeVisible();
      await refuseBehindMovedBasket();
    });
    await expect(page.getByText('Redemption has failed')).toBeVisible();

    await page.getByTestId('section-link-dfiusd').click();
    await reviewRequest(page, 'redemption');
    // Read once, not waited for: stored old amounts would give way to the new ones at the page's next read.
    expect(await reviewRows(page).allTextContents()).toEqual(rowsOf(await previewOf('redemption')));
  });
});

test('a redemption whose wallet answer is lost is said to have maybe been sent, not to have failed', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await letRouterSpend(visitor);
    const heldBefore = await balanceOf(indexToken, visitor);

    await openReview(page, 'redemption');
    await failTransactionAfter(page, 0, 'lose-answer');
    await confirm(page);

    await expect(whatHappened(page)).toHaveText(
      'your redemption may have been sent. check your wallet before you try again.'
    );
    expect(await balanceOf(indexToken, visitor)).toBe(heldBefore - AMOUNT);
  });
});
