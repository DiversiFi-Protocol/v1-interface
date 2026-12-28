import type { Page } from '@playwright/test';
import { type Address, erc20Abi, erc4626Abi, parseUnits } from 'viem';

import { usdPrimeVaultAbi } from '../src/abi/usdPrimeVault';
import { ACCOUNTS, balanceOf, onSnapshot, sendAs, USD_PRIME, world } from './chain';
import { startTermsService, type TermsService } from './termsService';
import { termsWindow } from './termsWindow';
import { expect, test } from './test';
import { giveShares, investPool, settleDeposits, settleRedemptions, usdc } from './usdPrimeChain';
import { openConnected, watchWallet } from './wallet';

/**
 * Every kind of transaction the app can send on this chain, pressed by an account that has not signed the terms.
 * Intent, in Stephen's words: "they're not allowed to make a transaction within our app if they have not signed"
 * (docs/decisions/2026-12-26-accounts-sign-the-terms-before-they-transact.md). Each press must ask for the signature
 * and send nothing, approvals included, and the same press once the account has signed must reach the wallet, which
 * shows the press was one that sends.
 *
 * Plain version: this tries every button that moves money, first without having agreed to the terms, then after.
 */
const usdPrimePath = `/vaults/${USD_PRIME.vault}`;

let service: TermsService;
test.beforeAll(async () => {
  service = await startTermsService();
});
test.afterAll(() => service?.stop());
test.beforeEach(() => service.forgetAll());

type Send = {
  path: string;
  account: Address;
  /** What must be on the chain before the page can offer the button. */
  prepare?: () => Promise<unknown>;
  /** Fills in what the button needs. */
  fill?: (page: Page) => Promise<void>;
  button: (page: Page) => ReturnType<Page['getByRole']>;
};

/** One of the DFiUSD section's screens, filled in up to its review, whose confirm button sends. */
const onDfiusd = (tab: 'swap' | 'mint & redeem', field: string, sell = false): Send => ({
  path: '/dfiusd',
  account: world().holder,
  fill: async (page) => {
    const screen = page.getByRole('region', { name: 'swap, mint and redeem' });
    await screen.getByRole('tab', { name: tab }).click();
    if (sell) await screen.getByRole('button', { name: /^switch/ }).click();
    await screen.getByRole('textbox', { name: field }).fill('5');
    await screen.getByRole('button', { name: /^review / }).click();
  },
  button: (page) => page.getByRole('button', { name: 'confirm', exact: true }),
});

/** A vault's form, filled in with an amount. */
const onVaultForm = (
  { path, account, prepare }: Pick<Send, 'path' | 'account' | 'prepare'>,
  { form, amount, button = `${form}-submit` }: { form: string; amount: string; button?: string }
): Send => ({
  path,
  account,
  prepare,
  fill: (page) => page.getByTestId(form).getByRole('textbox').first().fill(amount),
  button: (page) => page.getByTestId(form).getByTestId(button),
});

const depositor = { path: usdPrimePath, account: ACCOUNTS.screenedDepositor };
const listedDepositor = { path: usdPrimePath, account: ACCOUNTS.whitelistedDepositor };

const requestListedDeposit = async (whole: string) => {
  await sendAs(listedDepositor.account, {
    address: USD_PRIME.usdc,
    abi: erc20Abi,
    functionName: 'approve',
    args: [USD_PRIME.vault, usdc(whole)],
  });
  await sendAs(listedDepositor.account, {
    address: USD_PRIME.vault,
    abi: usdPrimeVaultAbi,
    functionName: 'requestDeposit',
    args: [usdc(whole), listedDepositor.account, listedDepositor.account, usdc('10')],
  });
};

const settleAWithdrawal = async () => {
  await giveShares(listedDepositor.account, '1000');
  await sendAs(listedDepositor.account, {
    address: USD_PRIME.vault,
    abi: usdPrimeVaultAbi,
    functionName: 'requestRedeem',
    args: [parseUnits('300', 18), listedDepositor.account, listedDepositor.account, usdc('10')],
  });
  await settleRedemptions();
};

const saver = () => ({ path: `/vaults/${world().savingsVault}`, account: world().holder });

const saveSomeDfiusd = async () => {
  const { savingsVault, indexToken, holder } = world();
  const amount = parseUnits('20', 18);
  await sendAs(holder, {
    address: indexToken,
    abi: erc20Abi,
    functionName: 'approve',
    args: [savingsVault, amount],
  });
  await sendAs(holder, {
    address: savingsVault,
    abi: erc4626Abi,
    functionName: 'deposit',
    args: [amount, holder],
  });
  expect(await balanceOf(savingsVault, holder)).toBeGreaterThan(0n);
};

const SENDS: Record<string, () => Send> = {
  'buying DFiUSD in a swap': () => onDfiusd('swap', 'you pay'),
  'selling DFiUSD in a swap': () => onDfiusd('swap', 'you pay', true),
  'minting DFiUSD': () => onDfiusd('mint & redeem', 'value to add'),
  'redeeming DFiUSD': () => onDfiusd('mint & redeem', 'you give', true),
  'a USD Prime deposit': () => onVaultForm(depositor, { form: 'usd-prime-deposit', amount: '300' }),
  'a USD Prime withdrawal': () =>
    onVaultForm(
      { ...depositor, prepare: () => giveShares(depositor.account, '500') },
      { form: 'usd-prime-withdrawal', amount: '300' }
    ),
  'a USD Prime withdrawal sent in two parts': () =>
    onVaultForm(
      { ...listedDepositor, prepare: investPool },
      { form: 'usd-prime-withdrawal', amount: '800', button: 'usd-prime-withdrawal-split' }
    ),
  'cancelling a USD Prime request': () => ({
    ...listedDepositor,
    prepare: () => requestListedDeposit('300'),
    button: (page) => page.getByTestId('usd-prime-request-cancel'),
  }),
  'claiming USD Prime shares': () => ({
    ...listedDepositor,
    prepare: async () => {
      await requestListedDeposit('300');
      await settleDeposits();
    },
    button: (page) => page.getByTestId('usd-prime-claim-shares'),
  }),
  'claiming the USDC of a USD Prime withdrawal': () => ({
    ...listedDepositor,
    prepare: settleAWithdrawal,
    button: (page) => page.getByTestId('usd-prime-claim-assets'),
  }),
  'a deposit in the savings vault': () =>
    onVaultForm(saver(), { form: 'vault-deposit', amount: '5' }),
  'a withdrawal from the savings vault': () =>
    onVaultForm({ ...saver(), prepare: saveSomeDfiusd }, { form: 'vault-withdraw', amount: '5' }),
};

for (const [name, sendOn] of Object.entries(SENDS)) {
  test(`${name} asks for the signature first and sends nothing until it is given`, async ({
    page,
  }) => {
    await onSnapshot(async () => {
      const { path, account, prepare, fill, button } = sendOn();
      await prepare?.();
      const wallet = await watchWallet(page);
      await openConnected(page, path, account);
      const { window, signMessage } = termsWindow(page);
      const sent = () => wallet.asked('eth_sendTransaction');

      await fill?.(page);
      await button(page).click();
      await expect(window.getByRole('heading')).toHaveText('Accept the terms to continue');
      expect(sent()).toEqual([]);

      await signMessage.click();
      await expect(window).toHaveCount(0);
      expect(sent()).toEqual([]);
      await button(page).click();
      await expect.poll(() => sent().length, { timeout: 30_000 }).toBeGreaterThan(0);
      await expect(window).toHaveCount(0);
    });
  });
}
