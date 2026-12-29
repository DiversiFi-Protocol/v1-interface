import type { Locator, Page } from '@playwright/test';
import {
  type Address,
  createWalletClient,
  decodeAbiParameters,
  decodeFunctionData,
  encodeAbiParameters,
  erc20Abi,
  type Hex,
  http,
  maxUint160,
  maxUint256,
  numberToHex,
  parseAbi,
  parseUnits,
} from 'viem';
import { hardhat, mainnet } from 'viem/chains';

import {
  balanceOf,
  onSnapshot,
  publicClient,
  RPC_URL,
  sendAs,
  testClient,
  withMiningPaused,
  world,
} from './chain';
import { serviceBehind, watchNotes } from './failedReads';
import { expect, test } from './test';
import {
  failTransactionAfter,
  moveWalletToNetwork,
  openConnected,
  rejectNextTransaction,
  walletNetwork,
} from './wallet';

/*
 * Swapping DFiUSD while other people trade in the same pool. Intent: a swap says the least it will pay, 0.05% under its
 * quote, and is sent with exactly that least, so it still lands when the pool moves slightly between the quote and the
 * swap, and never lands below what the review said
 * (docs/decisions/2026-12-26-swaps-land-up-to-0-05-percent-under-the-quote.md). After a swap that did not land, trying
 * again uses a new quote whose least the person sees first, and the confirmed page shows what arrived
 * (docs/decisions/2026-12-28-trying-a-swap-again-takes-a-new-quote.md).
 */
const { holder: visitor, secondHolder: otherTrader, indexToken, tokens, swapVenue } = world();
const TOLERANCE_BPS = 5n;
/** The page asks for a new quote every 20 seconds. */
const NEXT_QUOTE = { timeout: 45_000 };
const COIN_DECIMALS = 6;
const DFIUSD_DECIMALS = 18;
const FAR_AHEAD = 2 ** 48 - 1;

const routerAbi = parseAbi([
  'function execute(bytes commands, bytes[] inputs, uint256 deadline) payable',
]);
const permit2Abi = parseAbi([
  'function approve(address token, address spender, uint160 amount, uint48 expiration)',
]);
const quoterAbi = parseAbi([
  'struct PathKey { address intermediateCurrency; uint24 fee; int24 tickSpacing; address hooks; bytes hookData; }',
  'struct QuoteExactParams { address exactCurrency; PathKey[] path; uint128 exactAmount; }',
  'function quoteExactInput(QuoteExactParams params) returns (uint256 amountOut, uint256 gasEstimate)',
]);
const V4_SWAP_COMMAND = '0x10';
/** SWAP_EXACT_IN, SETTLE_ALL, TAKE_ALL. */
const SWAP_ACTIONS = '0x070c0f';
const actionsAndParams = [{ type: 'bytes' }, { type: 'bytes[]' }] as const;
const currencyAndAmount = [{ type: 'address' }, { type: 'uint128' }] as const;
const exactInput = [
  {
    type: 'tuple',
    components: [
      { name: 'currencyIn', type: 'address' },
      {
        name: 'path',
        type: 'tuple[]',
        components: [
          { name: 'intermediateCurrency', type: 'address' },
          { name: 'fee', type: 'uint24' },
          { name: 'tickSpacing', type: 'int24' },
          { name: 'hooks', type: 'address' },
          { name: 'hookData', type: 'bytes' },
        ],
      },
      { name: 'amountIn', type: 'uint128' },
      { name: 'amountOutMinimum', type: 'uint128' },
    ],
  },
] as const;

/** The path through the venue's pools, which share one fee and tick spacing, naming the coin each pool hands on. */
const pathThrough = (coins: Address[]) =>
  coins.map((intermediateCurrency) => ({
    intermediateCurrency,
    fee: swapVenue.pools.mUSDC.fee,
    tickSpacing: swapVenue.pools.mUSDC.tickSpacing,
    hooks: swapVenue.pools.mUSDC.hooks as Address,
    hookData: '0x' as Hex,
  }));

const quoteOf = async (coinIn: Address, coinsOut: Address[], amountIn: bigint) => {
  const { result } = await publicClient.simulateContract({
    address: swapVenue.quoter,
    abi: quoterAbi,
    functionName: 'quoteExactInput',
    args: [{ exactCurrency: coinIn, path: pathThrough(coinsOut), exactAmount: amountIn }],
  });
  return result[0];
};

/** Lets the venue's router spend `coin` for `account`, as the page's own two approvals do. */
const approveForSwaps = async (account: Address, coin: Address) => {
  await sendAs(account, {
    address: coin,
    abi: erc20Abi,
    functionName: 'approve',
    args: [swapVenue.permit2, maxUint256],
  });
  await sendAs(account, {
    address: swapVenue.permit2,
    abi: permit2Abi,
    functionName: 'approve',
    args: [coin, swapVenue.universalRouter, maxUint160, FAR_AHEAD],
  });
};

/** Sends the other trader's swap, taking whatever it pays, with a tip that puts it first in the next block. */
const sendOtherTrade = (coinIn: Address, coinOut: Address, amountIn: bigint) => {
  const swap = encodeAbiParameters(exactInput, [
    { currencyIn: coinIn, path: pathThrough([coinOut]), amountIn, amountOutMinimum: 0n },
  ]);
  const settle = encodeAbiParameters(currencyAndAmount, [coinIn, amountIn]);
  const take = encodeAbiParameters(currencyAndAmount, [coinOut, 0n]);
  const wallet = createWalletClient({
    account: otherTrader,
    chain: hardhat,
    transport: http(RPC_URL),
  });
  return wallet.writeContract({
    address: swapVenue.universalRouter,
    abi: routerAbi,
    functionName: 'execute',
    args: [
      V4_SWAP_COMMAND,
      [encodeAbiParameters(actionsAndParams, [SWAP_ACTIONS, [swap, settle, take]])],
      maxUint256,
    ],
    gas: 2_000_000n,
    maxPriorityFeePerGas: 50_000_000_000n,
    maxFeePerGas: 200_000_000_000n,
  });
};

const succeeded = async (hash: Hex) =>
  (await publicClient.waitForTransactionReceipt({ hash })).status === 'success';

/** The visitor's transaction to `to` that the chain has and has not mined, once the page has sent it. */
const waitForVisitorsTransaction = async (to: Address) => {
  let hash: Hex | undefined;
  await expect
    .poll(async () => {
      const { pending } = await testClient.getTxpoolContent();
      hash = Object.entries(pending)
        .filter(([sender]) => sender.toLowerCase() === visitor.toLowerCase())
        .flatMap(([, byNonce]) => Object.values(byNonce))
        .find((transaction) => transaction.to?.toLowerCase() === to.toLowerCase())?.hash;
      return hash;
    })
    .toBeDefined();
  return hash!;
};

/** The least the sent swap lets the router pay out, from its TAKE_ALL action. */
const leastSentIn = async (hash: Hex) => {
  const { input } = await publicClient.getTransaction({ hash });
  const { args } = decodeFunctionData({ abi: routerAbi, data: input });
  const [, params] = decodeAbiParameters(actionsAndParams, args[1][0]);
  return decodeAbiParameters(currencyAndAmount, params[2])[1];
};

const inCentsRoundedDown = (units: bigint, decimals: number, symbol: string) => {
  const cents = units / 10n ** BigInt(decimals - 2);
  return `${(Number(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })} ${symbol}`;
};

const leastUnder = (quoted: bigint) => (quoted * (10_000n - TOLERANCE_BPS)) / 10_000n;

const swapScreenOf = (page: Page) => page.getByRole('region', { name: 'swap, mint and redeem' });
const statedLeast = (page: Page) => page.getByTestId('dfiusd-swap-least');
const walletRequests = (page: Page) => page.getByTestId('dfiusd-wallet-requests');
const tryAgain = (page: Page) => swapScreenOf(page).getByRole('button', { name: 'try again' });
/** Records every text `row` shows from now on, however briefly. */
const recordTexts = (row: Locator) =>
  row.evaluateHandle((element) => {
    const shown = [element.textContent];
    new MutationObserver(() => shown.push(element.textContent)).observe(element, {
      characterData: true,
      childList: true,
      subtree: true,
    });
    return shown;
  });
const whatHappened = (page: Page) => swapScreenOf(page).getByRole('alert');
const WHAT_HAPPENED = '[aria-label="swap, mint and redeem"] [role="alert"]';
/** The amount beside "you received" on the confirmed page. */
const statedReceived = (page: Page) =>
  swapScreenOf(page).locator('dl > div', { hasText: 'you received' }).locator('dd');

/** Types an amount on the swap tab, `selling` DFiUSD for `coin` or buying it with `coin`, and opens the review. */
const reviewSwap = async (page: Page, selling: boolean, coin: string, amount: string) => {
  const swapScreen = swapScreenOf(page);
  if (selling) {
    await swapScreen
      .getByRole('button', { name: 'switch what you pay and what you receive' })
      .click();
  }
  const picker = swapScreen.getByRole('combobox', { name: selling ? 'receive' : 'pay with' });
  const option = picker.locator('option', { hasText: coin });
  await expect(option).toHaveCount(1);
  await picker.selectOption((await option.getAttribute('value'))!);
  await swapScreen.getByRole('textbox', { name: 'you pay' }).fill(amount);
  await swapScreen.getByRole('button', { name: 'review swap' }).click();
};

const openReview = async (page: Page, selling: boolean, coin: string, amount: string) => {
  await openConnected(page, '/dfiusd', visitor);
  await reviewSwap(page, selling, coin, amount);
};

/**
 * Presses confirm on a swap that needs no approval, and has the other trader's swap mined ahead of it in its block.
 * `whileItWaits` runs once the swap is sent and before anything is mined.
 */
const confirmBehindOtherTrade = (
  page: Page,
  coinIn: Address,
  coinOut: Address,
  amount: bigint,
  whileItWaits?: () => Promise<void>
) =>
  withMiningPaused(async () => {
    await swapScreenOf(page).getByRole('button', { name: 'confirm' }).click();
    const visitorsSwap = await waitForVisitorsTransaction(swapVenue.universalRouter);
    await whileItWaits?.();
    const otherTrade = await sendOtherTrade(coinIn, coinOut, amount);
    await testClient.mine({ blocks: 1 });
    expect(await succeeded(otherTrade)).toBe(true);
    return visitorsSwap;
  });

test('a sale still lands when another sale moves the pool slightly just before it', async ({
  page,
}) => {
  await onSnapshot(async () => {
    const sold = parseUnits('1000', DFIUSD_DECIMALS);
    await approveForSwaps(visitor, indexToken);
    await approveForSwaps(otherTrader, indexToken);
    const quoted = await quoteOf(indexToken, [tokens.mUSDC], sold);
    const heldBefore = await balanceOf(tokens.mUSDC, visitor);

    await openReview(page, true, 'mUSDC', '1000');
    const least = leastUnder(quoted);
    await expect(statedLeast(page)).toHaveText(inCentsRoundedDown(least, COIN_DECIMALS, 'mUSDC'));
    await swapScreenOf(page).getByTestId('dfiusd-review-info').hover();
    await expect(swapScreenOf(page).getByTestId('dfiusd-review-info-text')).toContainText(
      '0.05% under the quote'
    );

    const otherSale = parseUnits('9000', DFIUSD_DECIMALS);
    const swap = await confirmBehindOtherTrade(page, indexToken, tokens.mUSDC, otherSale);

    await expect(swapScreenOf(page).getByText('swap confirmed.')).toBeVisible();
    expect(await leastSentIn(swap)).toBe(least);
    const received = (await balanceOf(tokens.mUSDC, visitor)) - heldBefore;
    expect(received).toBeLessThan(quoted);
    expect(received).toBeGreaterThanOrEqual(least);
    await expect(statedReceived(page)).toHaveText(
      inCentsRoundedDown(received, COIN_DECIMALS, 'mUSDC')
    );
  });
});

test('buying through two pools still lands when another purchase moves one of them slightly just before it', async ({
  page,
}) => {
  await onSnapshot(async () => {
    const paid = parseUnits('1000', COIN_DECIMALS);
    await approveForSwaps(visitor, tokens.mUSDT);
    await approveForSwaps(otherTrader, tokens.mUSDC);
    const quoted = await quoteOf(tokens.mUSDT, [tokens.mUSDC, indexToken], paid);
    const heldBefore = await balanceOf(indexToken, visitor);

    await openReview(page, false, 'mUSDT', '1000');
    const least = leastUnder(quoted);
    await expect(statedLeast(page)).toHaveText(
      inCentsRoundedDown(least, DFIUSD_DECIMALS, 'DFiUSD')
    );

    const otherPurchase = parseUnits('9000', COIN_DECIMALS);
    const swap = await confirmBehindOtherTrade(page, tokens.mUSDC, indexToken, otherPurchase);

    await expect(swapScreenOf(page).getByText('swap confirmed.')).toBeVisible();
    expect(await leastSentIn(swap)).toBe(least);
    const received = (await balanceOf(indexToken, visitor)) - heldBefore;
    expect(received).toBeLessThan(quoted);
    expect(received).toBeGreaterThanOrEqual(least);
    await expect(statedReceived(page)).toHaveText(
      inCentsRoundedDown(received, DFIUSD_DECIMALS, 'DFiUSD')
    );
  });
});

/** Large enough that a swap of 1,000 sent before it would pay less than its least. */
const LARGE_PURCHASE = parseUnits('100000', COIN_DECIMALS);

test('a swap that would pay less than its least does not go through, and can be tried again at a new one', async ({
  page,
}) => {
  await onSnapshot(async () => {
    const paid = parseUnits('1000', COIN_DECIMALS);
    await approveForSwaps(otherTrader, tokens.mUSDC);
    const heldBefore = await balanceOf(indexToken, visitor);
    const coinsBefore = await balanceOf(tokens.mUSDC, visitor);

    await openReview(page, false, 'mUSDC', '1000');
    await expect(walletRequests(page)).toHaveText('approve + Permit2 approval + swap');
    const refusedSwap = await withMiningPaused(async () => {
      await swapScreenOf(page).getByRole('button', { name: 'confirm' }).click();
      await waitForVisitorsTransaction(tokens.mUSDC);
      await testClient.mine({ blocks: 1 });
      await waitForVisitorsTransaction(swapVenue.permit2);
      await testClient.mine({ blocks: 1 });
      const visitorsSwap = await waitForVisitorsTransaction(swapVenue.universalRouter);
      await sendOtherTrade(tokens.mUSDC, indexToken, LARGE_PURCHASE);
      await testClient.mine({ blocks: 1 });
      return visitorsSwap;
    });

    await expect(whatHappened(page)).toHaveText(
      'the swap didn’t go through. check the new amounts, then try again.'
    );
    expect(await succeeded(refusedSwap)).toBe(false);
    expect(await balanceOf(indexToken, visitor)).toBe(heldBefore);
    expect(await balanceOf(tokens.mUSDC, visitor)).toBe(coinsBefore);

    const newLeast = leastUnder(await quoteOf(tokens.mUSDC, [indexToken], paid));
    expect(newLeast).toBeLessThan(await leastSentIn(refusedSwap));
    const newLeastInWords = inCentsRoundedDown(newLeast, DFIUSD_DECIMALS, 'DFiUSD');
    await expect(statedLeast(page)).toHaveText(newLeastInWords);
    await expect(walletRequests(page)).toHaveText('swap');

    const secondSwap = await withMiningPaused(async () => {
      const leastsShown = await recordTexts(statedLeast(page));
      const requestsShown = await recordTexts(walletRequests(page));
      await tryAgain(page).click();
      const visitorsSwap = await waitForVisitorsTransaction(swapVenue.universalRouter);
      expect(new Set(await leastsShown.jsonValue())).toEqual(new Set([newLeastInWords]));
      expect(new Set(await requestsShown.jsonValue())).toEqual(new Set(['swap']));
      await testClient.mine({ blocks: 1 });
      return visitorsSwap;
    });
    await expect(swapScreenOf(page).getByText('swap confirmed.')).toBeVisible();
    expect(await leastSentIn(secondSwap)).toBe(newLeast);
    expect(await balanceOf(tokens.mUSDC, visitor)).toBe(coinsBefore - paid);
  });
});

/** The page's requests for a quote, for a test to refuse or hold; everything else the page asks the chain is answered. */
const quotesBehind = (page: Page) => {
  const quoterInCalldata = swapVenue.quoter.slice(2).toLowerCase();
  return serviceBehind(page, {
    picks: (request) => request.postData()?.toLowerCase().includes(quoterInCalldata) === true,
  });
};

test('after a swap that did not go through, nothing can be sent until the new least shows', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await approveForSwaps(visitor, tokens.mUSDC);
    await approveForSwaps(otherTrader, tokens.mUSDC);
    const paid = parseUnits('1000', COIN_DECIMALS);

    await openReview(page, false, 'mUSDC', '1000');
    await expect(walletRequests(page)).toHaveText('swap');
    const quotes = await quotesBehind(page);
    quotes.refuse();
    await confirmBehindOtherTrade(page, tokens.mUSDC, indexToken, LARGE_PURCHASE);

    await expect(whatHappened(page)).toHaveText('the swap didn’t go through. getting a new quote…');
    await expect(statedLeast(page)).toHaveText('…');
    await expect(tryAgain(page)).toBeDisabled();

    const notReadYet = 'the swap didn’t go through. a new quote could not be read yet.';
    await expect(whatHappened(page)).toHaveText(notReadYet);
    // The page asks again by itself, and the note has to hold meanwhile (docs/reference/shell.md, "When a read fails").
    quotes.hold();
    const replacedNotes = await watchNotes(page, { [WHAT_HAPPENED]: notReadYet });
    await quotes.isAsked();
    await expect(statedLeast(page)).toHaveText('…');
    await expect(tryAgain(page)).toBeDisabled();
    expect(await replacedNotes()).toEqual({});

    await quotes.answer();
    const newLeast = leastUnder(await quoteOf(tokens.mUSDC, [indexToken], paid));
    await expect(statedLeast(page)).toHaveText(
      inCentsRoundedDown(newLeast, DFIUSD_DECIMALS, 'DFiUSD'),
      NEXT_QUOTE
    );
    await expect(tryAgain(page)).toBeEnabled();
  });
});

test('a swap refused after the person left the page leaves no old least behind', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await approveForSwaps(visitor, tokens.mUSDC);
    await approveForSwaps(otherTrader, tokens.mUSDC);
    const paid = parseUnits('1000', COIN_DECIMALS);

    await openReview(page, false, 'mUSDC', '1000');
    await confirmBehindOtherTrade(page, tokens.mUSDC, indexToken, LARGE_PURCHASE, async () => {
      await page.getByTestId('account-block').click();
      await expect(page.getByTestId('account-page')).toBeVisible();
    });
    await expect(page.getByText('Swap has failed')).toBeVisible();

    await page.getByTestId('section-link-dfiusd').click();
    await reviewSwap(page, false, 'mUSDC', '1000');
    const newLeast = leastUnder(await quoteOf(tokens.mUSDC, [indexToken], paid));
    // Read once, not waited for: a stored old least would give way to the new one at the page's next quote.
    expect(await statedLeast(page).innerText()).toBe(
      inCentsRoundedDown(newLeast, DFIUSD_DECIMALS, 'DFiUSD')
    );
  });
});

test('a swap declined in the wallet after the pool moved is tried again at a new least', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await approveForSwaps(visitor, indexToken);
    await approveForSwaps(otherTrader, indexToken);
    const sold = parseUnits('1000', DFIUSD_DECIMALS);
    const least = leastUnder(await quoteOf(indexToken, [tokens.mUSDC], sold));

    await openReview(page, true, 'mUSDC', '1000');
    await expect(walletRequests(page)).toHaveText('swap');
    // Kept from the page until the swap is declined, so the declined swap carries the least from before the other sale.
    const quotes = await quotesBehind(page);
    quotes.refuse();
    const otherSale = parseUnits('9000', DFIUSD_DECIMALS);
    expect(await succeeded(await sendOtherTrade(indexToken, tokens.mUSDC, otherSale))).toBe(true);
    await expect(statedLeast(page)).toHaveText(inCentsRoundedDown(least, COIN_DECIMALS, 'mUSDC'));
    await rejectNextTransaction(page);
    await swapScreenOf(page).getByRole('button', { name: 'confirm' }).click();
    await expect(whatHappened(page)).toContainText(
      'you rejected the request in your wallet. nothing was sent.'
    );
    await quotes.answer();

    const newLeast = leastUnder(await quoteOf(indexToken, [tokens.mUSDC], sold));
    expect(newLeast).toBeLessThan(least);
    await expect(statedLeast(page)).toHaveText(
      inCentsRoundedDown(newLeast, COIN_DECIMALS, 'mUSDC'),
      NEXT_QUOTE
    );
    const swap = await withMiningPaused(async () => {
      await tryAgain(page).click();
      const visitorsSwap = await waitForVisitorsTransaction(swapVenue.universalRouter);
      await testClient.mine({ blocks: 1 });
      return visitorsSwap;
    });
    await expect(swapScreenOf(page).getByText('swap confirmed.')).toBeVisible();
    expect(await leastSentIn(swap)).toBe(newLeast);
  });
});

test('a declined swap is not asked for again by itself when the wallet changes network and comes back', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await approveForSwaps(otherTrader, indexToken);
    const sold = parseUnits('1000', DFIUSD_DECIMALS);
    const least = leastUnder(await quoteOf(indexToken, [tokens.mUSDC], sold));

    await openReview(page, true, 'mUSDC', '1000');
    await expect(walletRequests(page)).toHaveText('approve + Permit2 approval + swap');
    await failTransactionAfter(page, 2, 'decline');
    await swapScreenOf(page).getByRole('button', { name: 'confirm' }).click();
    await expect(whatHappened(page)).toContainText(
      'you rejected the request in your wallet. nothing was sent.'
    );

    // Small enough that the declined swap would still land at its old least, were it sent.
    const otherSale = parseUnits('4000', DFIUSD_DECIMALS);
    expect(await succeeded(await sendOtherTrade(indexToken, tokens.mUSDC, otherSale))).toBe(true);
    const newLeast = leastUnder(await quoteOf(indexToken, [tokens.mUSDC], sold));
    expect(newLeast).toBeLessThan(least);
    await expect(statedLeast(page)).toHaveText(
      inCentsRoundedDown(newLeast, COIN_DECIMALS, 'mUSDC'),
      NEXT_QUOTE
    );

    await withMiningPaused(async () => {
      await moveWalletToNetwork(page, numberToHex(mainnet.id));
      // The app asks the wallet back to its own network by itself.
      await expect.poll(() => walletNetwork(page)).toBe(numberToHex(hardhat.id));
      await tryAgain(page).click();
      const swap = await waitForVisitorsTransaction(swapVenue.universalRouter);
      expect(await leastSentIn(swap)).toBe(newLeast);
      await testClient.mine({ blocks: 1 });
    });
    await expect(swapScreenOf(page).getByText('swap confirmed.')).toBeVisible();
  });
});

/** Replaces a waiting transaction of the visitor's with an empty transfer to themselves, as a wallet's cancel does. */
const cancelInWallet = async (hash: Hex) => {
  const { nonce } = await publicClient.getTransaction({ hash });
  const wallet = createWalletClient({
    account: visitor,
    chain: hardhat,
    transport: http(RPC_URL),
  });
  return wallet.sendTransaction({
    to: visitor,
    value: 0n,
    nonce,
    gas: 21_000n,
    maxPriorityFeePerGas: 50_000_000_000n,
    maxFeePerGas: 200_000_000_000n,
  });
};

test('a swap canceled in the wallet before it is mined is not shown as confirmed', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await approveForSwaps(visitor, indexToken);
    const heldBefore = await balanceOf(tokens.mUSDC, visitor);

    await openReview(page, true, 'mUSDC', '1000');
    // The page can only follow a replacement of a transaction it has read once itself.
    const pageReadsItsSwap = page.waitForResponse((response) =>
      Boolean(response.request().postData()?.includes('eth_getTransactionByHash'))
    );
    const cancellation = await withMiningPaused(async () => {
      await swapScreenOf(page).getByRole('button', { name: 'confirm' }).click();
      const visitorsSwap = await waitForVisitorsTransaction(swapVenue.universalRouter);
      await pageReadsItsSwap;
      const emptyTransfer = await cancelInWallet(visitorsSwap);
      await testClient.mine({ blocks: 1 });
      return emptyTransfer;
    });

    expect(await succeeded(cancellation)).toBe(true);
    await expect(whatHappened(page)).toHaveText(
      'the swap didn’t go through. check the new amounts, then try again.'
    );
    await expect(tryAgain(page)).toBeEnabled();
    expect(await balanceOf(tokens.mUSDC, visitor)).toBe(heldBefore);
  });
});

test('a swap whose wallet answer is lost is said to have maybe been sent, not to have failed', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await approveForSwaps(visitor, indexToken);
    const sold = parseUnits('1000', DFIUSD_DECIMALS);
    const heldBefore = await balanceOf(indexToken, visitor);

    await openReview(page, true, 'mUSDC', '1000');
    await failTransactionAfter(page, 0, 'lose-answer');
    await swapScreenOf(page).getByRole('button', { name: 'confirm' }).click();

    await expect(whatHappened(page)).toHaveText(
      'your swap may have been sent. check your wallet before you try again.'
    );
    expect(await balanceOf(indexToken, visitor)).toBe(heldBefore - sold);
  });
});

test('the least stated follows the quote until confirm, then stays the one being sent', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await approveForSwaps(otherTrader, indexToken);
    const otherSale = parseUnits('4000', DFIUSD_DECIMALS);
    const expectedPay = swapScreenOf(page).getByText(/^≈ .* mUSDC$/);

    await openReview(page, true, 'mUSDC', '1000');
    const leastAtFirst = await statedLeast(page).innerText();
    expect(await succeeded(await sendOtherTrade(indexToken, tokens.mUSDC, otherSale))).toBe(true);
    await expect(statedLeast(page)).not.toHaveText(leastAtFirst, NEXT_QUOTE);
    await expect(statedLeast(page)).toHaveText(/ mUSDC$/);

    const leastAtConfirm = await statedLeast(page).innerText();
    const payAtConfirm = await expectedPay.innerText();
    const swap = await withMiningPaused(async () => {
      await swapScreenOf(page).getByRole('button', { name: 'confirm' }).click();
      await waitForVisitorsTransaction(indexToken);
      const otherTrade = await sendOtherTrade(indexToken, tokens.mUSDC, otherSale);
      await testClient.mine({ blocks: 1 });
      expect(await succeeded(otherTrade)).toBe(true);
      await waitForVisitorsTransaction(swapVenue.permit2);

      const requestsShown = await recordTexts(walletRequests(page));
      await expect(expectedPay).not.toHaveText(payAtConfirm, NEXT_QUOTE);
      await expect(statedLeast(page)).toHaveText(leastAtConfirm);
      expect(new Set(await requestsShown.jsonValue())).toEqual(
        new Set(['✓ approve + … Permit2 approval + swap'])
      );

      await testClient.mine({ blocks: 1 });
      const visitorsSwap = await waitForVisitorsTransaction(swapVenue.universalRouter);
      await testClient.mine({ blocks: 1 });
      return visitorsSwap;
    });

    await expect(swapScreenOf(page).getByText('swap confirmed.')).toBeVisible();
    expect(inCentsRoundedDown(await leastSentIn(swap), COIN_DECIMALS, 'mUSDC')).toBe(
      leastAtConfirm
    );
  });
});
