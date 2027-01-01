import type { Page } from '@playwright/test';
import { type Address, createWalletClient, erc20Abi, hexToString, http } from 'viem';
import { hardhat } from 'viem/chains';

import { ACCOUNTS, balanceOf, onSnapshot, RPC_URL, sendAs, USD_PRIME } from './chain';
import { MainnetRecording } from './mainnetRecording';
import { makeSafe, SafeWallet } from './safe';
import { serveWithScreening } from './screening';
import { TERMS_SERVICE_PORT } from './servers';
import { startTermsService, type TermsService } from './termsService';
import { publishedTerms, publishTerms, termsMessageFor, termsWindow } from './termsWindow';
import { expect, test } from './test';
import { usdc } from './usdPrimeChain';
import { DECLINED, openConnected, watchWallet } from './wallet';

/**
 * Accepting the terms before the first transaction, against DiversiFi's own terms service. Intent, in Stephen's words:
 * "we will have every account sign a message that says basically they've accepted the current version of our terms of
 * service", "we'll have an API that checks", and "they're not allowed to make a transaction within our app if they
 * have not signed"; "users should have to re-sign every time the terms change"; and a shared wallet signs as any other
 * does, with nothing of our own for it (docs/decisions/2026-12-26-accounts-sign-the-terms-before-they-transact.md).
 *
 * Plain version: a wallet that has not agreed to the terms can read everything and send nothing. It signs once, and
 * then everything works, until the terms change.
 */
const vaultPath = `/vaults/${USD_PRIME.vault}`;
const account = ACCOUNTS.screenedDepositor;
const NEXT_TERMS = { version: 'January 2027', fingerprint: '5e'.repeat(32) };

let service: TermsService;
test.beforeAll(async () => {
  service = await startTermsService();
});
test.afterAll(() => service?.stop());
test.beforeEach(() => service.forgetAll());

const depositForm = (page: Page) => {
  const form = page.getByTestId('usd-prime-deposit');
  return {
    amount: form.getByTestId('usd-prime-deposit-amount'),
    submit: form.getByTestId('usd-prime-deposit-submit'),
    failure: form.getByTestId('usd-prime-deposit-failure'),
  };
};

/** Types a deposit that needs an approval first, and presses its button. */
const pressDeposit = async (page: Page) => {
  const { amount, submit } = depositForm(page);
  await amount.fill('300');
  await expect(submit).toHaveText('Approve and request deposit');
  await submit.click();
};

/** Presses the button of the deposit already typed, and waits until its approval and request have gone through. */
const depositGoesThrough = async (page: Page, holder: Address) => {
  const before = await balanceOf(USD_PRIME.usdc, holder);
  const { amount, submit } = depositForm(page);
  await submit.click();
  await expect(amount).toHaveValue('', { timeout: 60_000 });
  await expect(termsWindow(page).window).toHaveCount(0);
  expect(await balanceOf(USD_PRIME.usdc, holder)).toBe(before - usdc('300'));
};

/** Signs the current terms for one of the chain's accounts away from the page, as in another browser. */
const signElsewhere = async (page: Page, signer: Address) => {
  const message = termsMessageFor(signer, await publishedTerms(page));
  const wallet = createWalletClient({ account: signer, chain: hardhat, transport: http(RPC_URL) });
  const saved = await fetch(`http://127.0.0.1:${TERMS_SERVICE_PORT}/v1/acceptances`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      account: signer,
      message,
      signature: await wallet.signMessage({ message }),
    }),
  });
  expect(saved.status).toBe(200);
};

test('an account signs the exact terms message once, and only then can it approve and deposit', async ({
  page,
}) => {
  await onSnapshot(async () => {
    const wallet = await watchWallet(page);
    await openConnected(page, vaultPath, account);
    const terms = await publishedTerms(page);
    const message = termsMessageFor(account, terms);
    const { window, message: shownMessage, signMessage } = termsWindow(page);

    await pressDeposit(page);
    await expect(window.getByRole('heading')).toHaveText('Accept the terms to continue');
    expect(await shownMessage.innerText()).toBe(message);
    await expect(shownMessage.getByRole('link')).toHaveAttribute(
      'href',
      'https://app.diversifi.tech/terms'
    );
    expect(wallet.asked('personal_sign')).toEqual([]);

    await signMessage.click();
    await expect(window).toHaveCount(0);
    await expect(page.getByText('Terms accepted')).toBeVisible();
    const [asked] = wallet.asked('personal_sign');
    expect(hexToString(asked.params[0] as `0x${string}`)).toBe(message);
    expect(service.acceptancesOf(account)).toEqual([
      expect.objectContaining({
        account: account.toLowerCase(),
        version: terms.version,
        fingerprint: terms.fingerprint,
        message,
        signature: expect.stringMatching(/^0x[0-9a-f]{130}$/),
      }),
    ]);
    // Signing sends nothing: the person's own press does, and the form still holds what they typed.
    expect(wallet.asked('eth_sendTransaction')).toEqual([]);
    await expect(depositForm(page).amount).toHaveValue('300');

    await depositGoesThrough(page, account);
    expect(wallet.asked('eth_sendTransaction')).toHaveLength(2);
    expect(wallet.asked('personal_sign')).toHaveLength(1);
  });
});

test('a 2 of 3 Safe whose owners sign on different days is accepted as any wallet is, and then transacts', async ({
  page,
}) => {
  await onSnapshot(async () => {
    const safe = await makeSafe();
    await sendAs(account, {
      address: USD_PRIME.usdc,
      abi: erc20Abi,
      functionName: 'transfer',
      args: [safe.address, usdc('300')],
    });
    const safeWallet = new SafeWallet(safe);
    const wallet = await watchWallet(page);
    wallet.answer = safeWallet.answer;
    await openConnected(page, vaultPath, safe.address);
    const { window, signMessage, notNow } = termsWindow(page);

    // The first owner signs; the Safe waits for a second, so the window is closed.
    await pressDeposit(page);
    await signMessage.click();
    await expect(window.getByRole('button', { name: 'Check your wallet' })).toBeDisabled();
    await expect.poll(() => wallet.asked('personal_sign')).toHaveLength(1);
    await notNow.click();
    await expect(window).toHaveCount(0);
    expect(service.acceptancesOf(safe.address)).toEqual([]);

    // Another day, another owner. The Safe has both signatures now, because the text is the same.
    await page.reload();
    safeWallet.present = safe.owners[1];
    await pressDeposit(page);
    await signMessage.click();
    await expect(window).toHaveCount(0);
    const [saved] = service.acceptancesOf(safe.address);
    expect(saved.message).toBe(termsMessageFor(safe.address, await publishedTerms(page)));
    expect(wallet.asked('eth_sendTransaction')).toEqual([]);

    await depositGoesThrough(page, safe.address);
  });
});

test('a signature declined in the wallet saves and sends nothing, and the next press asks again', async ({
  page,
}) => {
  const wallet = await watchWallet(page);
  wallet.answer = async ({ method }) => (method === 'personal_sign' ? DECLINED : undefined);
  await openConnected(page, vaultPath, account);
  const { window, problem, signMessage, notNow } = termsWindow(page);

  await pressDeposit(page);
  await signMessage.click();
  await expect(problem).toHaveText(
    'You declined the request in your wallet, so nothing was signed.'
  );
  await notNow.click();
  await expect(window).toHaveCount(0);
  await depositForm(page).submit.click();
  await expect(signMessage).toBeEnabled();
  expect(service.acceptancesOf(account)).toEqual([]);
  expect(wallet.asked('eth_sendTransaction')).toEqual([]);
});

test('a Safe’s signature with too few owners is refused by the service, and nothing is saved or sent', async ({
  page,
}) => {
  await onSnapshot(async () => {
    const safe = await makeSafe();
    await sendAs(account, {
      address: USD_PRIME.usdc,
      abi: erc20Abi,
      functionName: 'transfer',
      args: [safe.address, usdc('300')],
    });
    const safeWallet = new SafeWallet(safe);
    safeWallet.answersEarly = true;
    const wallet = await watchWallet(page);
    wallet.answer = safeWallet.answer;
    await openConnected(page, vaultPath, safe.address);
    const { window, problem, signMessage } = termsWindow(page);

    await pressDeposit(page);
    await signMessage.click();
    await expect(problem).toHaveText(
      'The signature could not be verified. Try again once your wallet has every signature it needs.'
    );
    expect(service.acceptancesOf(safe.address)).toEqual([]);

    // Pressed again once a second owner has signed, the same window accepts the Safe's finished signature.
    safeWallet.present = safe.owners[2];
    await signMessage.click();
    await expect(window).toHaveCount(0);
    expect(service.acceptancesOf(safe.address)).toHaveLength(1);
    expect(wallet.asked('eth_sendTransaction')).toEqual([]);
  });
});

test('a new version of the terms stops an open tab until it is reloaded, and is signed anew', async ({
  page,
}) => {
  await onSnapshot(async () => {
    const wallet = await watchWallet(page);
    await openConnected(page, vaultPath, account);
    const firstTerms = await publishedTerms(page);
    const { window, message, signMessage, reload } = termsWindow(page);
    await pressDeposit(page);
    await signMessage.click();
    await expect(window).toHaveCount(0);

    await publishTerms(page, NEXT_TERMS);
    await depositForm(page).submit.click();
    await expect(window.getByRole('heading')).toHaveText('The terms have changed');
    await expect(signMessage).toHaveCount(0);

    await reload.click();
    await pressDeposit(page);
    await expect(window.getByRole('heading')).toHaveText('Accept the terms to continue');
    expect(await message.innerText()).toBe(termsMessageFor(account, NEXT_TERMS));
    await signMessage.click();
    await expect(window).toHaveCount(0);
    expect(wallet.asked('eth_sendTransaction')).toEqual([]);
    expect(
      service.acceptancesOf(account).map(({ version, fingerprint }) => ({
        version,
        fingerprint,
      }))
    ).toEqual([firstTerms, NEXT_TERMS]);

    await depositGoesThrough(page, account);
  });
});

test('terms that change between an approval and its deposit stop the deposit, which the form says was not sent', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await signElsewhere(page, account);
    const wallet = await watchWallet(page);
    wallet.answer = async ({ method }) => {
      // The new version goes live while the wallet's approval is on its way.
      if (method === 'eth_sendTransaction') await publishTerms(page, NEXT_TERMS);
      return undefined;
    };
    await openConnected(page, vaultPath, account);
    const before = await balanceOf(USD_PRIME.usdc, account);

    await pressDeposit(page);
    await expect(termsWindow(page).window.getByRole('heading')).toHaveText(
      'The terms have changed',
      { timeout: 60_000 }
    );
    await expect(depositForm(page).failure).toHaveText(
      'This account’s acceptance of the terms isn’t confirmed, so this wasn’t sent.'
    );
    expect(wallet.asked('eth_sendTransaction')).toHaveLength(1);
    expect(await balanceOf(USD_PRIME.usdc, account)).toBe(before);
  });
});

test('a wallet found to be high risk while its approval is on its way is not asked to send the deposit', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await signElsewhere(page, account);
    const screening = await serveWithScreening(
      page,
      await MainnetRecording.open('screenedDepositor'),
      account
    );
    const wallet = await watchWallet(page);
    wallet.answer = async ({ method }) => {
      if (method === 'eth_sendTransaction') await screening.flag();
      return undefined;
    };
    await openConnected(page, vaultPath, account);
    const before = await balanceOf(USD_PRIME.usdc, account);

    await pressDeposit(page);
    await expect(page.getByText('Your address is restricted, so this wasn’t sent.')).toBeVisible({
      timeout: 60_000,
    });
    expect(wallet.asked('eth_sendTransaction')).toHaveLength(1);
    expect(await balanceOf(USD_PRIME.usdc, account)).toBe(before);
  });
});

test('while the terms service is down an unknown account is stopped and told so, and a remembered one carries on', async ({
  page,
}) => {
  await onSnapshot(async () => {
    const wallet = await watchWallet(page);
    await openConnected(page, vaultPath, account);
    const { window, signMessage, tryAgain } = termsWindow(page);
    await service.goDown();
    try {
      await pressDeposit(page);
      await expect(window.getByRole('heading')).toHaveText('Can’t confirm the terms right now');
      await tryAgain.click();
      await expect(tryAgain).toBeEnabled();
      await expect(signMessage).toHaveCount(0);
      expect(wallet.asked('eth_sendTransaction')).toEqual([]);

      await service.comeUp();
      await tryAgain.click();
      await signMessage.click();
      await expect(window).toHaveCount(0);

      await service.goDown();
      await page.reload();
      await depositForm(page).amount.fill('300');
      await depositGoesThrough(page, account);
    } finally {
      await service.goDown();
      await service.comeUp();
    }
  });
});

test('a signature that could not be saved is kept, and the next press saves it without asking the wallet again', async ({
  page,
}) => {
  const wallet = await watchWallet(page);
  await openConnected(page, vaultPath, account);
  const { window, problem, signMessage } = termsWindow(page);
  await pressDeposit(page);
  await expect(signMessage).toBeEnabled();
  // The service still answers, and its storage does not.
  await service.loseStorage();
  try {
    await signMessage.click();
    await expect(problem).toHaveText('The signature could not be saved. Try again in a moment.');
  } finally {
    await service.regainStorage();
  }
  await signMessage.click();
  await expect(window).toHaveCount(0);
  expect(service.acceptancesOf(account)).toHaveLength(1);
  expect(wallet.asked('personal_sign')).toHaveLength(1);
});

test('an account that signed in another browser is not asked here, on its first send or after a reload', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await signElsewhere(page, account);
    const wallet = await watchWallet(page);
    await openConnected(page, vaultPath, account);
    for (const visit of ['first', 'after a reload']) {
      if (visit !== 'first') await page.reload();
      await depositForm(page).amount.fill('300');
      await depositGoesThrough(page, account);
    }
    expect(wallet.asked('personal_sign')).toEqual([]);
  });
});

// Intent: iPhones from iOS 15.6 are kept working (docs/reference/dependencies.md), and iOS 15 lacks `AbortSignal.timeout`.
test('an account that signed can deposit from a browser without AbortSignal.timeout', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await signElsewhere(page, account);
    await page.addInitScript(() => {
      delete (AbortSignal as { timeout?: unknown }).timeout;
    });
    await openConnected(page, vaultPath, account);
    await depositForm(page).amount.fill('300');
    await depositGoesThrough(page, account);
  });
});

test('every page can be read without a wallet, and with one that has signed nothing, and none asks for a signature', async ({
  page,
}) => {
  const PAGES = [
    { path: '/dfiusd', shows: 'total reserves' },
    { path: vaultPath, shows: 'USD Prime Vault' },
    { path: '/account', shows: 'account' },
    { path: '/terms', shows: 'General Terms' },
    { path: '/terms/GeneralTerms', shows: 'General Terms and Conditions' },
    { path: '/terms/PrivacyNotice', shows: 'Privacy Notice' },
  ];
  const readEach = async () => {
    for (const { path, shows } of PAGES) {
      await page.goto(path);
      await expect(page.getByRole('main').getByText(shows).first()).toBeVisible();
      await expect(termsWindow(page).window).toHaveCount(0);
    }
  };
  await readEach();
  const wallet = await watchWallet(page);
  await openConnected(page, vaultPath, account);
  await readEach();
  expect(wallet.asked('personal_sign')).toEqual([]);
});
