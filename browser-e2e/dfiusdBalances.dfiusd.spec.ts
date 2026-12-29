import type { Page } from '@playwright/test';
import { type Address, encodeFunctionData, erc20Abi, parseAbi, parseUnits } from 'viem';

import { unitsText } from './accountFigures';
import { balanceOf, onSnapshot, publicClient, sendAs, world } from './chain';
import { expect, test } from './test';
import { onContractRead } from './usdPrimeChain';
import { openConnected } from './wallet';

/**
 * The wallet's balances on the DFiUSD form on the v2 reserve manager, where buying and minting are on.
 *
 * Intent: on the DFiUSD page, a wallet's balance is cut to the cent exactly, so buying, selling and redeeming show and
 * fill in every whole cent the wallet holds and never more than it holds.
 *
 * Intent: a wallet's balance shows as a number only when it has been read, and as a dash when it could not be. So the
 * form neither works a mint limit out from an unread balance nor calls an amount too large for it, and it offers no
 * review until the balance is known to cover the amount.
 *
 * Plain version: a wallet with 1.15 sees 1.15 and can sell or redeem all of it. When one balance cannot be seen, that
 * one is a dash, the others stay, and the page does not guess.
 */

const reserveAbi = parseAbi([
  'function getCurrentAssetParams() view returns ((address assetAddress, uint88 targetAllocationQ88, uint8 decimals)[])',
]);
const TOO_LARGE = 'amount is above your balance.';

const Q88 = 2n ** 88n;
const CENT = 10n ** 16n;

/** The basket in its order, with what the holder has of each coin: its text cut to the cent, and at 18 decimals. */
const basketHeldBy = async (holder: Address) => {
  const basket = await publicClient.readContract({
    address: world().reserveManager,
    abi: reserveAbi,
    functionName: 'getCurrentAssetParams',
  });
  return Promise.all(
    basket.map(async ({ assetAddress, targetAllocationQ88, decimals }) => {
      const units = await balanceOf(assetAddress, holder);
      const symbol = await publicClient.readContract({
        address: assetAddress,
        abi: erc20Abi,
        functionName: 'symbol',
      });
      return {
        symbol,
        balance: unitsText(units, decimals),
        scaled: units * 10n ** BigInt(18 - decimals),
        targetAllocationQ88,
      };
    })
  );
};

/** The most the page offers to mint: the smallest balance over its coin's target share, less a cent. */
const mintLimitOf = (basket: Awaited<ReturnType<typeof basketHeldBy>>) => {
  const [smallest] = basket
    .filter(({ targetAllocationQ88 }) => targetAllocationQ88 > 0n)
    .map(({ scaled, targetAllocationQ88 }) => (scaled * Q88) / targetAllocationQ88)
    .sort((one, other) => (one < other ? -1 : 1));
  return unitsText(smallest - CENT, 18);
};

/** Switches the page's reads of what `holder` has of `token`, and of nothing else, between refused and answered. */
const balanceReadOf = async (page: Page, token: Address, holder: Address) => {
  let refused = false;
  await onContractRead(
    page,
    token,
    encodeFunctionData({ abi: erc20Abi, functionName: 'balanceOf', args: [holder] }),
    (route, id) =>
      refused
        ? route.fulfill({
            json: { jsonrpc: '2.0', id, error: { code: -32000, message: 'refused by the test' } },
          })
        : route.fallback()
  );
  return { refuse: () => void (refused = true), answer: () => void (refused = false) };
};

const swapScreen = (page: Page) => page.getByRole('region', { name: 'swap, mint and redeem' });
/** The line under the amount that fills it in when pressed: the balance, or the most the wallet can mint. */
const fillButton = (page: Page) =>
  swapScreen(page).getByRole('button', { name: /^(balance|you can mint up to) / });
const flip = (page: Page, name: string) => swapScreen(page).getByRole('button', { name }).click();

/**
 * Types an amount the wallet covers, then has the balance it is taken from stop and start answering. Review is on
 * before the balance goes, so the quote and the wallet requests are ready and only the unread balance can turn it off.
 */
const expectReviewToWaitForBalance = async (
  page: Page,
  read: Awaited<ReturnType<typeof balanceReadOf>>,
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
    await expect(fillButton(page)).toHaveText(`you can mint up to ${mintLimitOf(held)}`);
    await expectToFillIn(page, 'value to add', mintLimitOf(held));

    await flip(page, 'switch to redeem');
    await expect(fillButton(page)).toHaveText('balance 1.15 DFiUSD');
    await expectToFillIn(page, 'you give', '1.15');
    await screen.getByRole('button', { name: 'review redeem' }).click();
    await screen.getByRole('button', { name: 'confirm' }).click();
    await expect(screen.getByText('redemption confirmed.')).toBeVisible();
    expect(await balanceOf(indexToken, SAVER)).toBe(0n);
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
  await expectReviewToWaitForBalance(page, mDAIRead, {
    field: 'value to add',
    review: 'review mint',
    whenRead: `you can mint up to ${mintLimitOf(held)}`,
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
  await expectReviewToWaitForBalance(page, dfiusdRead, {
    field: 'you pay',
    review: 'review swap',
    whenRead,
    whenUnread,
  });

  await swapScreen(page).getByRole('tab', { name: 'mint & redeem' }).click();
  await flip(page, 'switch to redeem');
  await expectReviewToWaitForBalance(page, dfiusdRead, {
    field: 'you give',
    review: 'review redeem',
    whenRead,
    whenUnread,
  });
});
