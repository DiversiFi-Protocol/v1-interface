import type { Page } from '@playwright/test';
import { type Address, encodeFunctionData, erc20Abi, type Hex, parseAbi, parseUnits } from 'viem';

import { mintBurnRouterAbi } from '../src/abi/mintBurnRouter';
import { unitsText } from './accountFigures';
import { balanceOf, onSnapshot, publicClient, sendAs, world } from './chain';
import { expect, test } from './test';
import { onContractRead } from './usdPrimeChain';
import { openConnected } from './wallet';

/**
 * The wallet's balances and the most it can mint, on the DFiUSD form on the v2 reserve manager, where buying and
 * minting are on.
 *
 * Intent: on the DFiUSD page, a wallet's balance is cut to the cent exactly, so buying, selling and redeeming show and
 * fill in every whole cent the wallet holds and never more than it holds.
 *
 * Intent: a wallet's balance shows as a number only when it has been read, and as a dash when it could not be. So the
 * form neither works a mint limit out from an unread balance nor calls an amount too large for it, and it offers no
 * review until the balance is known to cover the amount.
 *
 * Intent: the most the page says a wallet can mint is what its coins really pay for, the mint fee counted. Pressing it,
 * or max, fills in an amount that can be reviewed and mints, and one cent more is above the balance.
 *
 * Plain version: a wallet with 1.15 sees 1.15 and can sell or redeem all of it. When one balance cannot be seen, that
 * one is a dash, the others stay, and the page does not guess. When the page says how much you can mint, you can mint
 * that much.
 */

const reserveAbi = parseAbi([
  'function getCurrentAssetParams() view returns ((address assetAddress, uint88 targetAllocationQ88, uint8 decimals)[])',
  'function getCompoundingMintFeeQ96() view returns (uint256)',
  'function setMintFeeQ96(uint256)',
]);
const TOO_LARGE = 'amount is above your balance.';

/** A cent of DFiUSD, in its own units. */
const CENT = 10n ** 16n;

/** The basket in its order, with what the holder has of each coin, as its text cut to the cent. */
const basketHeldBy = async (holder: Address) => {
  const basket = await publicClient.readContract({
    address: world().reserveManager,
    abi: reserveAbi,
    functionName: 'getCurrentAssetParams',
  });
  return Promise.all(
    basket.map(async ({ assetAddress, decimals }) => {
      const units = await balanceOf(assetAddress, holder);
      const symbol = await publicClient.readContract({
        address: assetAddress,
        abi: erc20Abi,
        functionName: 'symbol',
      });
      return { symbol, balance: unitsText(units, decimals) };
    })
  );
};

/** Whether the holder has every coin a mint of this much takes, by the router's own count of them. */
const coversMint = async (holder: Address, mintAmount: bigint) => {
  const taken = await publicClient.readContract({
    address: world().mintBurnRouter,
    abi: mintBurnRouterAbi,
    functionName: 'previewMint',
    args: [mintAmount],
  });
  const held = await Promise.all(taken.map(({ assetAddress }) => balanceOf(assetAddress, holder)));
  return taken.every(({ amount }, place) => amount <= held[place]);
};

/**
 * The most the holder can mint, in whole cents of DFiUSD: found by asking the router about one amount after another, so
 * no sum of the app's is repeated here.
 */
const mostMintableCents = async (holder: Address) => {
  let covered = 0n;
  let tooMuch = 1n;
  while (await coversMint(holder, tooMuch * CENT)) {
    covered = tooMuch;
    tooMuch *= 2n;
  }
  while (tooMuch - covered > 1n) {
    const middle = (covered + tooMuch) / 2n;
    if (await coversMint(holder, middle * CENT)) covered = middle;
    else tooMuch = middle;
  }
  return covered;
};

/** The most the page offers to mint. */
const mintLimitOf = async (holder: Address) => unitsText(await mostMintableCents(holder), 2);

/** Switches one of the page's reads, and nothing else, between refused and answered. */
const switchableRead = async (page: Page, target: Address, readData: Hex) => {
  let refused = false;
  await onContractRead(page, target, readData, (route, id) =>
    refused
      ? route.fulfill({
          json: { jsonrpc: '2.0', id, error: { code: -32000, message: 'refused by the test' } },
        })
      : route.fallback()
  );
  return { refuse: () => void (refused = true), answer: () => void (refused = false) };
};
const balanceReadOf = (page: Page, token: Address, holder: Address) =>
  switchableRead(
    page,
    token,
    encodeFunctionData({ abi: erc20Abi, functionName: 'balanceOf', args: [holder] })
  );

const swapScreen = (page: Page) => page.getByRole('region', { name: 'swap, mint and redeem' });
/** The line under the amount that fills it in when pressed: the balance, or the most the wallet can mint. */
const fillButton = (page: Page) =>
  swapScreen(page).getByRole('button', { name: /^(balance|you can mint up to) / });
const flip = (page: Page, name: string) => swapScreen(page).getByRole('button', { name }).click();

/**
 * Types an amount the wallet covers, then has a read it depends on, such as the balance it is taken from, stop and start
 * answering. Review is on before the read goes, so the quote and the wallet requests are ready and only the unread
 * figure can turn it off.
 */
const expectReviewToWaitForRead = async (
  page: Page,
  read: Awaited<ReturnType<typeof switchableRead>>,
  {
    field,
    review: reviewName,
    whenRead,
    whenUnread,
  }: { field: string; review: string; whenRead: string; whenUnread: string }
) => {
  const screen = swapScreen(page);
  const review = screen.getByRole('button', { name: reviewName });
  await screen.getByRole('textbox', { name: field }).fill('5');
  await expect(fillButton(page)).toHaveText(whenRead);
  await expect(review).toBeEnabled();

  read.refuse();
  await expect(fillButton(page)).toHaveText(whenUnread);
  await expect(review).toBeDisabled();
  await expect(screen).not.toContainText(TOO_LARGE);

  read.answer();
  await expect(fillButton(page)).toHaveText(whenRead);
  await expect(review).toBeEnabled();
  await screen.getByRole('textbox', { name: field }).fill('999999999999');
  await expect(screen.getByRole('alert')).toHaveText(TOO_LARGE);
  await expect(review).toBeDisabled();
};

/** One of anvil's own accounts, which holds none of the world's coins, so it holds exactly what a test gives it. */
const SAVER: Address = '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f';
/** Amounts a float cuts wrongly: the first two to a cent less than is held, and the last to 2.20, more than is held. */
const COINS_GIVEN = { mUSDC: '1.16', mUSDT: '4.35', mDAI: '2.199999999999999999' };

/** Gives the saver `amount` of a coin of the world's from the holder. */
const give = async (token: Address, amount: string) => {
  const decimals = await publicClient.readContract({
    address: token,
    abi: erc20Abi,
    functionName: 'decimals',
  });
  await sendAs(world().holder, {
    address: token,
    abi: erc20Abi,
    functionName: 'transfer',
    args: [SAVER, parseUnits(amount, decimals)],
  });
};

/** Presses the line under the amount, then max, and expects each to fill in the amount the line shows. */
const expectToFillIn = async (page: Page, field: string, amount: string) => {
  const input = swapScreen(page).getByRole('textbox', { name: field });
  for (const button of [fillButton(page), swapScreen(page).getByRole('button', { name: 'max' })]) {
    await input.fill('');
    await button.click();
    await expect(input).toHaveValue(amount);
  }
};

test('each balance is cut to the cent exactly, and filling one in leaves nothing of it behind', async ({
  page,
}) => {
  const { indexToken, tokens } = world();
  await onSnapshot(async () => {
    await give(indexToken, '1.15');
    for (const [symbol, amount] of Object.entries(COINS_GIVEN)) await give(tokens[symbol], amount);
    const held = await basketHeldBy(SAVER);
    const mintLimit = await mintLimitOf(SAVER);
    await openConnected(page, '/dfiusd', SAVER);
    const screen = swapScreen(page);

    const payWith = screen.getByRole('combobox', { name: 'pay with' });
    await expect(payWith.getByRole('option')).toHaveText(
      held.map(({ symbol, balance }) => `${symbol} · ${balance}`)
    );
    for (const [place, { symbol, balance }] of held.entries()) {
      await payWith.selectOption(String(place));
      await expect(fillButton(page)).toHaveText(`balance ${balance} ${symbol}`);
      await expectToFillIn(page, 'you pay', balance);
    }
    await flip(page, 'switch what you pay and what you receive');
    await expect(fillButton(page)).toHaveText('balance 1.15 DFiUSD');
    await expectToFillIn(page, 'you pay', '1.15');

    await screen.getByRole('tab', { name: 'mint & redeem' }).click();
    for (const { symbol, balance } of held) {
      await expect(screen.getByText(`${symbol}balance ${balance}`, { exact: true })).toBeVisible();
    }
    await expect(fillButton(page)).toHaveText(`you can mint up to ${mintLimit}`);
    await expectToFillIn(page, 'value to add', mintLimit);

    await flip(page, 'switch to redeem');
    await expect(fillButton(page)).toHaveText('balance 1.15 DFiUSD');
    await expectToFillIn(page, 'you give', '1.15');
    await screen.getByRole('button', { name: 'review redeem' }).click();
    await screen.getByRole('button', { name: 'confirm' }).click();
    await expect(screen.getByText('redemption confirmed.')).toBeVisible();
    expect(await balanceOf(indexToken, SAVER)).toBe(0n);
  });
});

const setMintFee = (share: string) =>
  sendAs(world().admin, {
    address: world().reserveManager,
    abi: reserveAbi,
    functionName: 'setMintFeeQ96',
    args: [(parseUnits(share, 18) * 2n ** 96n) / 10n ** 18n],
  });

for (const { title, fee, coins } of [
  {
    title: 'the fee the reserve has, and a million of each coin',
    coins: { mUSDC: '1000000', mUSDT: '1000000', mDAI: '1000000' },
  },
  {
    title: 'nearly the highest fee there can be, and the 18-decimal coin running out first',
    fee: '0.0099',
    coins: { mUSDC: '5000', mUSDT: '5000', mDAI: '123.456789012345678901' },
  },
  // A quarter of the basket is mDAI, so 100 of it would back exactly 400.00: only the reserve's rounding up makes the
  // most 399.99.
  {
    title: 'no fee, and a round balance of the 18-decimal coin running out first',
    fee: '0',
    coins: { mUSDC: '5000', mUSDT: '5000', mDAI: '100' },
  },
]) {
  test(`the most a wallet can mint fills in an amount that mints: ${title}`, async ({ page }) => {
    const { indexToken, tokens } = world();
    await onSnapshot(async () => {
      if (fee !== undefined) await setMintFee(fee);
      for (const [symbol, amount] of Object.entries(coins)) await give(tokens[symbol], amount);
      const limitCents = await mostMintableCents(SAVER);
      const limit = unitsText(limitCents, 2);
      const typed = (cents: bigint) => unitsText(cents, 2).replaceAll(',', '');
      await openConnected(page, '/dfiusd', SAVER);
      const screen = swapScreen(page);
      const review = screen.getByRole('button', { name: 'review mint' });
      await screen.getByRole('tab', { name: 'mint & redeem' }).click();

      await expect(fillButton(page)).toHaveText(`you can mint up to ${limit}`);
      await screen.getByRole('textbox', { name: 'value to add' }).fill(typed(limitCents + 1n));
      await expect(screen.getByRole('alert')).toHaveText(TOO_LARGE);
      await expect(review).toBeDisabled();

      await expectToFillIn(page, 'value to add', typed(limitCents));
      await expect(review).toBeEnabled();
      await expect(screen.getByRole('alert')).toHaveCount(0);
      await review.click();
      await screen.getByRole('button', { name: 'confirm' }).click();
      await expect(screen.getByText('mint confirmed.')).toBeVisible();
      expect(await balanceOf(indexToken, SAVER)).toBe(limitCents * CENT);
    });
  });
}

test('while the mint fee cannot be read, the page names no mint limit and offers no review', async ({
  page,
}) => {
  const { holder, reserveManager } = world();
  const feeRead = await switchableRead(
    page,
    reserveManager,
    encodeFunctionData({ abi: reserveAbi, functionName: 'getCompoundingMintFeeQ96' })
  );
  await openConnected(page, '/dfiusd', holder);
  await swapScreen(page).getByRole('tab', { name: 'mint & redeem' }).click();
  await expectReviewToWaitForRead(page, feeRead, {
    field: 'value to add',
    review: 'review mint',
    whenRead: `you can mint up to ${await mintLimitOf(holder)}`,
    whenUnread: 'you can mint up to -',
  });
});

test('a coin whose balance cannot be read shows a dash, the others their numbers, and minting no limit', async ({
  page,
}) => {
  const { holder, tokens } = world();
  const held = await basketHeldBy(holder);
  const mDAIRead = await balanceReadOf(page, tokens.mDAI, holder);
  mDAIRead.refuse();
  await openConnected(page, '/dfiusd', holder);
  const screen = swapScreen(page);
  const shown = held.map(({ symbol, balance }) => ({
    symbol,
    balance: symbol === 'mDAI' ? '-' : balance,
  }));

  const payWith = screen.getByRole('combobox', { name: 'pay with' });
  await expect(payWith.getByRole('option')).toHaveText(
    shown.map(({ symbol, balance }) => `${symbol} · ${balance}`)
  );
  for (const [place, { symbol, balance }] of shown.entries()) {
    await payWith.selectOption(String(place));
    await expect(fillButton(page)).toHaveText(`balance ${balance} ${symbol}`);
  }

  await screen.getByRole('tab', { name: 'mint & redeem' }).click();
  for (const { symbol, balance } of shown) {
    await expect(screen.getByText(`${symbol}balance ${balance}`, { exact: true })).toBeVisible();
  }
  await expect(fillButton(page)).toHaveText('you can mint up to -');
  await expect(fillButton(page)).toBeDisabled();
  await expect(screen.getByRole('button', { name: 'max' })).toBeDisabled();

  mDAIRead.answer();
  await expectReviewToWaitForRead(page, mDAIRead, {
    field: 'value to add',
    review: 'review mint',
    whenRead: `you can mint up to ${await mintLimitOf(holder)}`,
    whenUnread: 'you can mint up to -',
  });
});

test('selling and redeeming wait for an unread balance, and do not call an amount too large for it', async ({
  page,
}) => {
  const { holder, indexToken } = world();
  const whenRead = `balance ${unitsText(await balanceOf(indexToken, holder), 18)} DFiUSD`;
  const whenUnread = 'balance - DFiUSD';
  const dfiusdRead = await balanceReadOf(page, indexToken, holder);
  await openConnected(page, '/dfiusd', holder);

  await flip(page, 'switch what you pay and what you receive');
  await expectReviewToWaitForRead(page, dfiusdRead, {
    field: 'you pay',
    review: 'review swap',
    whenRead,
    whenUnread,
  });

  await swapScreen(page).getByRole('tab', { name: 'mint & redeem' }).click();
  await flip(page, 'switch to redeem');
  await expectReviewToWaitForRead(page, dfiusdRead, {
    field: 'you give',
    review: 'review redeem',
    whenRead,
    whenUnread,
  });
});
