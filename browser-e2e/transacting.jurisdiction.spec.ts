import type { Page } from '@playwright/test';
import { type Address, erc20Abi, erc4626Abi, parseEther } from 'viem';

import { usdPrimeVaultAbi } from '../src/abi/usdPrimeVault';
import { ACCOUNTS, balanceOf, onSnapshot, RPC_URL, sendAs, USD_PRIME, world } from './chain';
import { expect, test } from './test';
import { investPool, settleDeposits, usdc } from './usdPrimeChain';
import { placeVisitor, type VisitorPlace } from './visitor';
import { moveWalletToNetwork, openConnected } from './wallet';

/**
 * What a visitor from an unauthorized jurisdiction can do with a connected wallet, on a build of the app served by the
 * site's own Worker with its deployed settings. Intent, in Stephen's words: "just show a banner at the top that says
 * "you are accessing this app from an unauthorized jursidiction" and block any transacting"
 * (docs/decisions/2026-12-27-unauthorized-jurisdictions-view-under-a-banner.md). Every form is tried twice, from the
 * United States and from Germany, so that a form that is off for some other reason fails here.
 *
 * Plain version: from a place that is not allowed, no button that moves money works, and the wallet is never asked.
 * From a place that is allowed, the same buttons work.
 */
const UNITED_STATES: VisitorPlace = { country: 'US' };
const GERMANY: VisitorPlace = { country: 'DE' };

const usdPrimePath = `/vaults/${USD_PRIME.vault}`;
const saver = ACCOUNTS.whitelistedDepositor;
const { holder, indexToken: dfiusd, instantVault } = world();
const { mDAI } = world().tokens;

const MOVES_SOMETHING = [
  'eth_sendTransaction',
  'eth_sendRawTransaction',
  'eth_sign',
  'personal_sign',
  'eth_signTypedData_v4',
];

/** What the wallet was asked to send or sign: the test wallet passes every such request on to the chain. */
const watchWalletRequests = (page: Page) => {
  const asked: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'POST' || new URL(request.url()).origin !== RPC_URL) return;
    for (const { method } of [request.postDataJSON()].flat()) {
      if (MOVES_SOMETHING.includes(method)) asked.push(method);
    }
  });
  return asked;
};

const swapScreen = (page: Page) => page.getByRole('region', { name: 'swap, mint and redeem' });
const banner = (page: Page) => page.getByTestId('jurisdiction-banner');

/** One thing a person can send from a page: what they type, the button that sends it, and what it changes. */
type Send = {
  name: string;
  /** Types the amount and waits until the page has worked out what it comes to. */
  fill?: (page: Page) => Promise<void>;
  offButton: { testId: string; says: string };
  press: (page: Page) => Promise<void>;
  /** The coin or share that the send moves, and whether the wallet then has more or less of it. */
  moves: { token: Address; direction: 'in' | 'out' };
};

const typeOnDfiusdScreen = async (page: Page, field: string, amount: string) => {
  await swapScreen(page).getByRole('textbox', { name: field }).fill(amount);
  const receives = swapScreen(page).getByText(/^you (get|receive)$/);
  await expect(receives.locator('+ div').locator('span').first()).toHaveText(/[1-9]/);
};
const sendThroughReview = async (page: Page, review: string) => {
  const screen = swapScreen(page);
  await screen.getByRole('button', { name: review }).click();
  await screen.getByRole('button', { name: 'confirm' }).click();
  await screen.getByRole('button', { name: 'done' }).click({ timeout: 60_000 });
};
const DFIUSD_OFF = { testId: 'dfiusd-submit', says: 'unavailable in your jurisdiction' };

const typeOnForm = (testId: string, amount: string, workedOut: string) => async (page: Page) => {
  await page.getByTestId(testId).getByRole('textbox').first().fill(amount);
  await expect(page.getByTestId(workedOut)).toContainText(/\d/);
};
const sendForm = (testId: string, button: string) => async (page: Page) => {
  await page.getByTestId(button).click();
  await expect(page.getByTestId(testId).getByRole('textbox').first()).toHaveValue('', {
    timeout: 60_000,
  });
};
const formOff = (testId: string) => ({
  testId: `${testId}-submit`,
  says: 'Unavailable in your jurisdiction',
});
const sendRow = (button: string) => async (page: Page) => {
  await page.getByTestId(button).click();
  await expect(page.getByTestId(button)).toHaveCount(0, { timeout: 60_000 });
};

/** A deposit of the saver's that is ready to claim, and another that can still be cancelled. */
const haveDepositsToClaimAndCancel = async () => {
  await investPool();
  const requestDeposit = async (whole: string) => {
    await sendAs(saver, {
      address: USD_PRIME.usdc,
      abi: erc20Abi,
      functionName: 'approve',
      args: [USD_PRIME.vault, usdc(whole)],
    });
    await sendAs(saver, {
      address: USD_PRIME.vault,
      abi: usdPrimeVaultAbi,
      functionName: 'requestDeposit',
      args: [usdc(whole), saver, saver, usdc('10')],
    });
  };
  await requestDeposit('400');
  await settleDeposits();
  await requestDeposit('200');
};

const haveSharesToWithdraw = async () => {
  const deposited = parseEther('60');
  await sendAs(holder, {
    address: mDAI,
    abi: erc20Abi,
    functionName: 'approve',
    args: [instantVault, deposited],
  });
  await sendAs(holder, {
    address: instantVault,
    abi: erc4626Abi,
    functionName: 'deposit',
    args: [deposited, holder],
  });
};

const PAGES: {
  name: string;
  path: string;
  account: Address;
  prepare?: () => Promise<void>;
  sends: Send[];
}[] = [
  {
    name: 'the DFiUSD page',
    path: '/dfiusd',
    account: holder,
    sends: [
      {
        name: 'swap',
        fill: (page) => typeOnDfiusdScreen(page, 'you pay', '25'),
        offButton: DFIUSD_OFF,
        press: (page) => sendThroughReview(page, 'review swap'),
        moves: { token: dfiusd, direction: 'in' },
      },
      {
        name: 'mint',
        fill: async (page) => {
          await swapScreen(page).getByRole('tab', { name: 'mint & redeem' }).click();
          await typeOnDfiusdScreen(page, 'value to add', '50');
        },
        offButton: DFIUSD_OFF,
        press: (page) => sendThroughReview(page, 'review mint'),
        moves: { token: dfiusd, direction: 'in' },
      },
      {
        name: 'redeem',
        fill: async (page) => {
          await swapScreen(page).getByRole('button', { name: 'switch to redeem' }).click();
          await typeOnDfiusdScreen(page, 'you give', '20');
        },
        offButton: DFIUSD_OFF,
        press: (page) => sendThroughReview(page, 'review redeem'),
        moves: { token: dfiusd, direction: 'out' },
      },
    ],
  },
  {
    name: 'the USD Prime page',
    path: usdPrimePath,
    account: saver,
    prepare: haveDepositsToClaimAndCancel,
    sends: [
      {
        name: 'claim',
        offButton: { testId: 'usd-prime-claim-shares', says: 'Claim shares' },
        press: sendRow('usd-prime-claim-shares'),
        moves: { token: USD_PRIME.vault, direction: 'in' },
      },
      {
        name: 'cancel',
        offButton: { testId: 'usd-prime-request-cancel', says: 'Cancel request' },
        press: sendRow('usd-prime-request-cancel'),
        moves: { token: USD_PRIME.usdc, direction: 'in' },
      },
      {
        name: 'deposit request',
        fill: typeOnForm('usd-prime-deposit', '300', 'usd-prime-deposit-expected-received'),
        offButton: formOff('usd-prime-deposit'),
        press: sendForm('usd-prime-deposit', 'usd-prime-deposit-submit'),
        moves: { token: USD_PRIME.usdc, direction: 'out' },
      },
      {
        name: 'split withdrawal request',
        fill: typeOnForm('usd-prime-withdrawal', '950', 'usd-prime-withdrawal-expected-received'),
        offButton: formOff('usd-prime-withdrawal'),
        press: sendForm('usd-prime-withdrawal', 'usd-prime-withdrawal-split'),
        moves: { token: USD_PRIME.vault, direction: 'out' },
      },
    ],
  },
  {
    name: 'the page of a vault that settles at once',
    path: `/vaults/${instantVault}`,
    account: holder,
    prepare: haveSharesToWithdraw,
    sends: [
      {
        name: 'deposit',
        fill: typeOnForm('vault-deposit', '100', 'vault-deposit-preview'),
        offButton: formOff('vault-deposit'),
        press: sendForm('vault-deposit', 'vault-deposit-submit'),
        moves: { token: mDAI, direction: 'out' },
      },
      {
        name: 'withdrawal',
        fill: typeOnForm('vault-withdraw', '40', 'vault-withdraw-preview'),
        offButton: formOff('vault-withdraw'),
        press: sendForm('vault-withdraw', 'vault-withdraw-submit'),
        moves: { token: mDAI, direction: 'in' },
      },
    ],
  },
];

for (const { name, path, account, prepare, sends } of PAGES) {
  test(`from the United States ${name} works everything out, and its buttons are off and ask the wallet nothing`, async ({
    page,
    baseURL,
  }) => {
    await onSnapshot(async () => {
      await prepare?.();
      await placeVisitor(page, baseURL!, UNITED_STATES);
      const asked = watchWalletRequests(page);
      await openConnected(page, path, account);
      await expect(banner(page)).toBeVisible();

      for (const { name: sendName, fill, offButton, moves } of sends) {
        await test.step(sendName, async () => {
          const before = await balanceOf(moves.token, account);
          await fill?.(page);
          const button = page.getByTestId(offButton.testId);
          await expect(button).toHaveText(offButton.says);
          await expect(button).toBeDisabled();
          await button.click({ force: true });
          expect(await balanceOf(moves.token, account)).toBe(before);
        });
      }
      // The one other way to send from these pages, which a withdrawal above today's cash offers.
      await expect(page.getByTestId('usd-prime-withdrawal-split')).toHaveCount(0);
      expect(asked).toEqual([]);
    });
  });

  test(`from Germany the same buttons of ${name} send`, async ({ page, baseURL }) => {
    await onSnapshot(async () => {
      await prepare?.();
      await placeVisitor(page, baseURL!, GERMANY);
      const asked = watchWalletRequests(page);
      await openConnected(page, path, account);

      for (const { name: sendName, fill, press, moves } of sends) {
        await test.step(sendName, async () => {
          const before = await balanceOf(moves.token, account);
          const askedBefore = asked.length;
          await fill?.(page);
          await press(page);
          expect(asked.length).toBeGreaterThan(askedBefore);
          const change = (await balanceOf(moves.token, account)) - before;
          expect(change > 0n ? 'in' : change < 0n ? 'out' : 'nothing').toBe(moves.direction);
        });
      }
      await expect(banner(page)).toHaveCount(0);
    });
  });
}

test('without a wallet, the prompt offers a balance and no swap, and the forms are off already', async ({
  page,
  baseURL,
}) => {
  await placeVisitor(page, baseURL!, UNITED_STATES);
  await page.goto('/dfiusd');
  await expect(swapScreen(page).getByText('connect a wallet')).toHaveText(
    'connect a wallet to see your balance.'
  );
  await page.goto(usdPrimePath);
  for (const testId of ['usd-prime-deposit', 'usd-prime-withdrawal']) {
    const submit = page.getByTestId(`${testId}-submit`);
    await expect(submit).toHaveText('Unavailable in your jurisdiction');
    await expect(submit).toBeDisabled();
    await expect(page.getByTestId(`${testId}-blocker`)).toHaveCount(0);
  }
});

test('a wallet on another network is not offered a switch that would lead nowhere', async ({
  page,
  baseURL,
}) => {
  await onSnapshot(async () => {
    await haveDepositsToClaimAndCancel();
    await placeVisitor(page, baseURL!, UNITED_STATES);
    await openConnected(page, usdPrimePath, saver);
    await expect(page.getByTestId('usd-prime-claim-shares')).toBeVisible();
    await moveWalletToNetwork(page, '0x1');
    await expect(page.getByTestId('usd-prime-claim-shares')).toHaveText('Claim shares');
    await expect(page.getByTestId('usd-prime-deposit-submit')).toHaveText(
      'Unavailable in your jurisdiction'
    );
    await expect(page.getByTestId('usd-prime-actions')).not.toContainText(/switch/i);
  });
});

test('a page opened in Germany and pressed in the United States asks the wallet nothing, and says why', async ({
  page,
  baseURL,
}) => {
  await onSnapshot(async () => {
    const visitor = await placeVisitor(page, baseURL!, GERMANY);
    const asked = watchWalletRequests(page);
    await openConnected(page, usdPrimePath, saver);
    const deposit = page.getByTestId('usd-prime-deposit');
    await deposit.getByTestId('usd-prime-deposit-amount').fill('300');
    const submit = deposit.getByTestId('usd-prime-deposit-submit');
    await expect(submit).toHaveText('Approve and request deposit');
    await expect(submit).toBeEnabled();
    await expect(banner(page)).toHaveCount(0);

    visitor.moveTo(UNITED_STATES);
    await submit.click();
    await expect(banner(page)).toBeVisible();
    await expect(submit).toHaveText('Unavailable in your jurisdiction');
    await expect(submit).toBeDisabled();
    expect(asked).toEqual([]);
  });
});

test('a visitor who moves between the approval and the request has only the approval sent', async ({
  page,
  baseURL,
}) => {
  await onSnapshot(async () => {
    const visitor = await placeVisitor(page, baseURL!, GERMANY);
    const asked = watchWalletRequests(page);
    await openConnected(page, usdPrimePath, saver);
    const before = await balanceOf(USD_PRIME.usdc, saver);
    const deposit = page.getByTestId('usd-prime-deposit');
    await deposit.getByTestId('usd-prime-deposit-amount').fill('300');
    const submit = deposit.getByTestId('usd-prime-deposit-submit');
    await expect(submit).toHaveText('Approve and request deposit');

    page.on('request', () => {
      if (asked.length > 0) visitor.moveTo(UNITED_STATES);
    });
    await submit.click();
    await expect(deposit.getByTestId('usd-prime-deposit-failure')).toHaveText(
      'Transactions are unavailable in your jurisdiction, so this wasn’t sent.',
      { timeout: 60_000 }
    );
    await expect(submit).toHaveText('Unavailable in your jurisdiction');
    expect(asked).toEqual(['eth_sendTransaction']);
    expect(await balanceOf(USD_PRIME.usdc, saver)).toBe(before);
  });
});

test('a visitor who moves between the approval and the swap has only the approval sent', async ({
  page,
  baseURL,
}) => {
  await onSnapshot(async () => {
    const visitor = await placeVisitor(page, baseURL!, GERMANY);
    const asked = watchWalletRequests(page);
    await openConnected(page, '/dfiusd', holder);
    const before = await balanceOf(dfiusd, holder);
    await typeOnDfiusdScreen(page, 'you pay', '25');
    const screen = swapScreen(page);
    await screen.getByRole('button', { name: 'review swap' }).click();
    await expect(screen.getByText('wallet requests').locator('..')).toContainText('+');

    page.on('request', () => {
      if (asked.length > 0) visitor.moveTo(UNITED_STATES);
    });
    await screen.getByRole('button', { name: 'confirm' }).click();
    await expect(screen.getByRole('alert')).toHaveText(
      'transactions are unavailable in your jurisdiction, so this wasn’t sent.',
      { timeout: 60_000 }
    );
    await expect(page.getByTestId('dfiusd-submit')).toHaveText('unavailable in your jurisdiction');
    expect(asked).toEqual(['eth_sendTransaction']);
    expect(await balanceOf(dfiusd, holder)).toBe(before);
  });
});

test('when the site cannot say where the visitor is, nothing is sent and the button offers a reload', async ({
  page,
  baseURL,
}) => {
  await onSnapshot(async () => {
    await placeVisitor(page, baseURL!, GERMANY);
    const asked = watchWalletRequests(page);
    await openConnected(page, usdPrimePath, saver);
    const deposit = page.getByTestId('usd-prime-deposit');
    await deposit.getByTestId('usd-prime-deposit-amount').fill('300');
    const submit = deposit.getByTestId('usd-prime-deposit-submit');
    await expect(submit).toBeEnabled();

    await page.route(new URL('/terms-version.json', baseURL).href, (route) => route.abort());
    await submit.click();
    await expect(submit).toHaveText('We could not check your location');
    await expect(submit).toBeDisabled();
    expect(asked).toEqual([]);

    await page.unroute(new URL('/terms-version.json', baseURL).href);
    await deposit.getByRole('button', { name: 'Reload' }).click();
    await expect(submit).toHaveText('Request deposit');
    await expect(banner(page)).toHaveCount(0);
  });
});
