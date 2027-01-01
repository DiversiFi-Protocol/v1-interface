import type { Locator, Page } from '@playwright/test';
import {
  type AbiFunction,
  type Address,
  createWalletClient,
  decodeFunctionData,
  encodeFunctionData,
  encodeFunctionResult,
  erc20Abi,
  formatUnits,
  getAbiItem,
  getAddress,
  type Hex,
  http,
  isAddressEqual,
  parseAbi,
  parseGwei,
  parseUnits,
  toFunctionSelector,
} from 'viem';
import { hardhat } from 'viem/chains';

import { usdPrimeDepositScreenerAbi } from '../src/abi/usdPrimeDepositScreener';
import { usdPrimeLensAbi } from '../src/abi/usdPrimeLens';
import { usdPrimeVaultAbi } from '../src/abi/usdPrimeVault';
import { usdPrimeWithdrawalScreenerAbi } from '../src/abi/usdPrimeWithdrawalScreener';
import {
  formatHeldAmount,
  formatSharePrice,
  formatUnitsWithSymbol,
  USD_PRIME_SHARE_PRICE_DECIMALS,
} from '../src/lib/vaults/amounts';
import {
  ACCOUNTS,
  balanceOf,
  onSnapshot,
  publicClient,
  RPC_URL,
  sendAs,
  testClient,
  USD_PRIME,
  withMiningPaused,
} from './chain';
import { expect, test } from './test';
import {
  asOperator,
  asTimelock,
  asYearlyRate,
  depositScreeningFee,
  giveShares,
  investPool,
  lendToSecondBorrower,
  lensInvestments,
  momentText,
  onContractRead,
  setFees,
  setRequestMinimums,
  setWhitelisted,
  settleDeposits,
  settleRedemptions,
  usdc,
  VENUE_THAT_REVERTS,
  venueWithNoRate,
} from './usdPrimeChain';
import {
  connectWallet,
  disconnectWallet,
  failTransactionAfter,
  installWallet,
  moveWalletToAccount,
  openConnected,
  pickAccountInWallet,
  rejectNextTransaction,
} from './wallet';

/**
 * The Vaults section and the USD Prime Vault's page, the way a depositor meets them, on a private chain where
 * dfi-vaults' own deploy and devnet scripts put the real contracts (`pnpm e2e:chain`). A wallet on DiversiFi's approved
 * list requests at the vault; any other wallet goes through the screening contracts, sees the screening fee, the
 * expected fee and the most it accepts in fees on each request, and can cancel until a request is checked. The
 * operator's side (screen, settle, freeze, the deposit switch) is played from the test by the devnet's operator
 * account, and every step is checked on the page and on the chain. Ported from v2-interface's
 * `browser-e2e/usdPrime.spec.ts`.
 *
 * Plain version: this opens the USD Prime page as a saver, asks to put money in and take it out through the page,
 * plays DiversiFi approving and settling the requests, and checks that the page and the blockchain agree at every
 * step.
 */
const vault = USD_PRIME.vault;
const whitelistedHolder = ACCOUNTS.whitelistedDepositor;
const screenedHolder = ACCOUNTS.screenedDepositor;
/** A listed saver of the chain's own, apart from the page's wallet, whose requests and shares only shape the vault. */
const otherSaver = '0x14dC79964da2C08b23698B3D3cc7Ca32193d9955' as Address;
const vaultPath = `/vaults/${vault}`;

const coreAbi = parseAbi([
  'function setWhitelisted(address account, bool whitelisted)',
  'function setFrozen(address account, bool frozen)',
  'function setDepositsOpen(bool open)',
  'function setAsideFrozen(uint8 queue, uint256 requestId)',
  'function settleDeposits(uint256 maxRequests) returns (uint256)',
  'function settleRedemptions(uint256 maxRequests) returns (uint256)',
  'function requestRedeem(uint256 shares, address controller, address owner, uint256 maxFee) returns (uint256)',
  'function convertToShares(uint256 assets) view returns (uint256)',
  'function convertToAssets(uint256 shares) view returns (uint256)',
  'function maxMint(address controller) view returns (uint256)',
  'function maxDeposit(address controller) view returns (uint256)',
  'function maxWithdraw(address controller) view returns (uint256)',
  'function requestDeposit(uint256 assets, address controller, address owner, uint256 maxFee) returns (uint256)',
  'function deposit(uint256 assets, address receiver, address controller) returns (uint256)',
  'function depositRequestsOf(address controller, uint256 start, uint256 count) view returns (uint256[] ids, uint256 total)',
  'function redeemRequestsOf(address controller, uint256 start, uint256 count) view returns (uint256[] ids, uint256 total)',
]);
const screenerAbi = parseAbi([
  'function approve(uint256 requestId) returns (uint256)',
  'function reject(uint256 requestId)',
  'function requestsOf(address controller, uint256 start, uint256 count) view returns (uint256[] ids, uint256 total)',
]);
const mintableAbi = parseAbi(['function mint(address to, uint256 amount)']);

const quotedDepositFee = (assets: bigint) =>
  publicClient.readContract({
    address: USD_PRIME.lens,
    abi: usdPrimeLensAbi,
    functionName: 'quoteDepositFee',
    args: [assets],
  });
const inUsdc = (units: bigint) => formatUnitsWithSymbol(units, 6, 'USDC');

/** The holder's newest request id at a screener. */
const newestScreenerRequest = async (screener: Address, holder: Address) => {
  const [, total] = await publicClient.readContract({
    address: screener,
    abi: screenerAbi,
    functionName: 'requestsOf',
    args: [holder, 0n, 0n],
  });
  const [ids] = await publicClient.readContract({
    address: screener,
    abi: screenerAbi,
    functionName: 'requestsOf',
    args: [holder, total - 1n, 1n],
  });
  return ids[0];
};

/** The holder's newest deposit request id at the core vault. */
const newestVaultDepositRequest = async (holder: Address) => {
  const [, total] = await publicClient.readContract({
    address: vault,
    abi: coreAbi,
    functionName: 'depositRequestsOf',
    args: [holder, 0n, 0n],
  });
  const [ids] = await publicClient.readContract({
    address: vault,
    abi: coreAbi,
    functionName: 'depositRequestsOf',
    args: [holder, total - 1n, 1n],
  });
  return ids[0];
};

/** The holder's newest withdrawal request id at the core vault. */
const newestVaultRedeemRequest = async (holder: Address) => {
  const [, total] = await publicClient.readContract({
    address: vault,
    abi: coreAbi,
    functionName: 'redeemRequestsOf',
    args: [holder, 0n, 0n],
  });
  const [ids] = await publicClient.readContract({
    address: vault,
    abi: coreAbi,
    functionName: 'redeemRequestsOf',
    args: [holder, total - 1n, 1n],
  });
  return ids[0];
};

/** Fills a request form and sends it with whatever maximum fee the form holds. */
const request = async (page: Page, testId: string, amount: string) => {
  const form = page.getByTestId(testId);
  await form.getByTestId(`${testId}-amount`).fill(amount);
  await expect(form.getByTestId(`${testId}-expected-fee`)).not.toHaveText('-');
  const submit = form.getByTestId(`${testId}-submit`);
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(form.getByTestId(`${testId}-amount`)).toHaveValue('', { timeout: 60_000 });
  await expect(form.getByTestId(`${testId}-failure`)).toHaveCount(0);
};

/** Reads what the expected fee's pop-up says about the max fee, then moves off it, since it covers the send button. */
const expectMaxFeeWords = async (page: Page, testId: string, words: string) => {
  const form = page.getByTestId(testId);
  const popUp = form.getByTestId(`${testId}-fee-info-text`);
  await form.getByTestId(`${testId}-fee-info`).hover();
  await expect(popUp).toBeVisible();
  await expect(popUp).toContainText(`so the fee at settlement may be higher. ${words}`);
  await page.mouse.move(0, 0);
  await expect(popUp).toBeHidden();
};

const requestRows = (page: Page) => page.getByTestId('usd-prime-request');

/**
 * How many of a wallet's newest requests of each kind the page reads: `REQUESTS_SHOWN` in `src/lib/vaults/usdPrime.ts`,
 * typed here because that module reads the app's Vite settings when it loads, which a test run does not have.
 */
const REQUESTS_SHOWN = 25n;

test('the side menu’s USD Prime entry opens the USD Prime vault’s page', async ({ page }) => {
  await page.goto('/');
  await page
    .getByRole('navigation', { name: 'sections' })
    .getByRole('link', { name: 'USD Prime', exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`/vaults/${vault}$`));
  await expect(page.getByTestId('vault-page-name')).toContainText('USD Prime Vault');
  await expect(page.getByTestId('vault-page-name')).toContainText('DFiPRIMEUSD');
  // A fresh deployment's seed sets the price at one dollar, read from the chain, to all six of USDC's decimals.
  await expect(page.getByTestId('vault-page-share-price')).toHaveText('1.000000 USDC');
  // Whether this visitor's requests would be checked, and so pay a screening fee, is not known yet.
  for (const testId of REQUEST_FORMS) {
    await expectMaxFeeWords(
      page,
      testId,
      'If it is above your max fee, your request is handed back to you, less any screening fee.'
    );
  }
  await expect(page.getByTestId('usd-prime-deposit-fee')).toHaveText('0.00%');
  await expect(page.getByTestId('usd-prime-fees')).toContainText(`plus ${inUsdc(usdc('1'))}`);

  // A link to a vault the list does not name is refused rather than read.
  await page.goto(`/vaults/0x000000000000000000000000000000000000dEaD`);
  await expect(page.getByTestId('unknown-vault')).toContainText('not listed on this network');
});

const REQUEST_FORMS = ['usd-prime-deposit', 'usd-prime-withdrawal'] as const;
const APPROVED_LIST_WORDS = 'Wallets on DiversiFi’s approved list pay no screening fee.';

const withdrawalScreeningFee = () =>
  publicClient.readContract({
    address: USD_PRIME.withdrawalScreener,
    abi: usdPrimeWithdrawalScreenerAbi,
    functionName: 'screeningFee',
  });

const askOnBothForms = async (page: Page) => {
  await page.getByTestId('usd-prime-deposit-amount').fill('1000');
  await page.getByTestId('usd-prime-withdrawal-amount').fill('500');
};

const expectOnBothForms = async (page: Page, amounts: { deposit: string; withdrawal: string }) => {
  await expect(page.getByTestId('usd-prime-deposit-amount')).toHaveValue(amounts.deposit);
  await expect(page.getByTestId('usd-prime-withdrawal-amount')).toHaveValue(amounts.withdrawal);
};
const ASKED = { deposit: '1000', withdrawal: '500' };
const NOTHING_ASKED = { deposit: '', withdrawal: '' };

/** Waits until the page has read the connected wallet, so what the forms hold by then is what they keep. */
const waitForWalletRead = (page: Page, route: 'screened' | 'vault') =>
  expect(page.getByTestId('usd-prime-actions')).toHaveAttribute('data-route', route);

/**
 * Opens the page with no wallet connected and `account`'s ready to connect, and asks 1,000 USDC of the deposit form and
 * 500 shares of the withdrawal form. The vault charges percentages, so its fee on a whole request differs from its fee
 * on what the screening fee leaves of it.
 */
const askWithNoWallet = async (page: Page, account: Address) => {
  await setFees({
    depositFeeWad: parseUnits('0.01', 18),
    withdrawalFeeWad: parseUnits('0.01', 18),
  });
  await installWallet(page, account);
  await page.goto(vaultPath);
  await askOnBothForms(page);
};

/** Holds what `askWithNoWallet` asked to the minimums and fees the contracts give a checked wallet, or an approved one. */
const expectRequestFigures = async (page: Page, route: 'screened' | 'vault') => {
  const isScreened = route === 'screened';
  const depositFee = isScreened ? await depositScreeningFee() : 0n;
  const withdrawalFee = isScreened ? await withdrawalScreeningFee() : 0n;
  const withdrawalFeeShares = isScreened ? await screeningFeeShares() : 0n;
  const vaultWithdrawalFee = await redeemFee(parseUnits('500', 18) - withdrawalFeeShares);
  await expect(page.getByTestId('usd-prime-deposit-minimum')).toHaveText(
    `Minimum ${inUsdc(usdc('100') + depositFee)}`
  );
  await expect(page.getByTestId('usd-prime-deposit-expected-fee')).toHaveText(
    inUsdc(depositFee + (await quotedDepositFee(usdc('1000') - depositFee)))
  );
  await expect(page.getByTestId('usd-prime-withdrawal-minimum')).toHaveText(
    `Minimum ${formatUnitsWithSymbol(parseUnits('100', 18) + withdrawalFeeShares, 18, 'shares', 'up')}`
  );
  await expect(page.getByTestId('usd-prime-withdrawal-expected-fee')).toHaveText(
    inUsdc(withdrawalFee + vaultWithdrawalFee)
  );
};

/** Every figure the two forms show for the amounts asked. */
const requestFigures = (page: Page) =>
  Promise.all(
    REQUEST_FORMS.flatMap((testId) =>
      ['minimum', 'expected-fee', 'expected-received', 'max-fee-value'].map((figure) =>
        page.getByTestId(`${testId}-${figure}`).textContent()
      )
    )
  );

// Intent: docs/decisions/2026-12-26-usd-prime-forms-count-the-screening-fee-before-a-wallet-connects.md.
test('with no wallet connected, both request forms show what a checked wallet is asked for, and one that connects sees the same figures', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await askWithNoWallet(page, screenedHolder);
    await expectRequestFigures(page, 'screened');
    for (const [testId, screeningFee] of [
      ['usd-prime-deposit', await depositScreeningFee()],
      ['usd-prime-withdrawal', await withdrawalScreeningFee()],
    ] as const) {
      await expect(page.getByTestId(`${testId}-info-text`)).toContainText(APPROVED_LIST_WORDS);
      await expect(page.getByTestId(`${testId}-fee-info-text`)).toContainText(
        `Includes a ${inUsdc(screeningFee)} screening fee, kept even if the request is turned down. ${APPROVED_LIST_WORDS}`
      );
    }
    const beforeConnecting = await requestFigures(page);

    await connectWallet(page, screenedHolder);
    await waitForWalletRead(page, 'screened');
    await expectRequestFigures(page, 'screened');
    expect(await requestFigures(page)).toEqual(beforeConnecting);
    // This wallet pays the fee, so neither pop-up speaks of the wallets that do not.
    for (const testId of REQUEST_FORMS) {
      await expect(page.getByTestId(testId)).not.toContainText('approved list');
    }
  });
});

// Intent: the same decision record: an approved-list wallet pays no screening fee, so connecting one takes it off.
test('connecting a wallet on the approved list takes the screening fee off both request forms', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await askWithNoWallet(page, whitelistedHolder);
    await expectRequestFigures(page, 'screened');

    await connectWallet(page, whitelistedHolder);
    await waitForWalletRead(page, 'vault');
    await expectRequestFigures(page, 'vault');
    for (const testId of REQUEST_FORMS) {
      await expect(page.getByTestId(testId)).not.toContainText('screening fee');
    }
  });
});

/** Has the page wait for `holder`'s USDC balance until the returned release is called, as a slow connection does. */
const holdBalanceRead = async (page: Page, holder: Address) => {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await onContractRead(
    page,
    USD_PRIME.usdc,
    encodeFunctionData({ abi: erc20Abi, functionName: 'balanceOf', args: [holder] }),
    async (route) => {
      await released;
      await route.fallback();
    }
  );
  return () => release();
};

// Intent: docs/decisions/2026-12-28-usd-prime-forms-keep-what-was-typed-when-a-wallet-connects.md.
test('what was typed before a wallet connects stays in both request forms while the wallet is read, and is sent as typed', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await askWithNoWallet(page, screenedHolder);
    const deposit = page.getByTestId('usd-prime-deposit');
    const withdrawal = page.getByTestId('usd-prime-withdrawal');
    await deposit.getByTestId('usd-prime-deposit-fee-info').click();
    await deposit.getByTestId('usd-prime-deposit-max-fee-modify').click();
    await deposit.getByTestId('usd-prime-deposit-max-fee').fill('75');
    await page.keyboard.press('Escape');

    const releaseBalance = await holdBalanceRead(page, screenedHolder);
    await connectWallet(page, screenedHolder);
    // Connected, with its balance and approvals not known yet: the forms say so, and send nothing.
    for (const testId of REQUEST_FORMS) {
      await expect(page.getByTestId(`${testId}-blocker`)).toHaveText(
        'Reading this wallet’s balance.'
      );
      await expect(page.getByTestId(`${testId}-submit`)).toBeDisabled();
    }
    await expect(page.getByTestId('usd-prime-requests-unread')).toHaveText(
      'Reading this wallet’s requests.'
    );
    await expect(page.getByTestId('vault-page')).not.toContainText('Connect a wallet to see');
    await expectOnBothForms(page, ASKED);

    releaseBalance();
    await waitForWalletRead(page, 'screened');
    await expectOnBothForms(page, ASKED);
    // The wallet holds no shares, so the withdrawal it finds in its form is refused rather than sent.
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-blocker')).toHaveText(
      'That is more than the 0.00 shares you hold.'
    );
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-submit')).toBeDisabled();

    await deposit.getByTestId('usd-prime-deposit-submit').click();
    await expect(deposit.getByTestId('usd-prime-deposit-amount')).toHaveValue('', {
      timeout: 60_000,
    });
    const asked = await publicClient.readContract({
      address: USD_PRIME.depositScreener,
      abi: usdPrimeDepositScreenerAbi,
      functionName: 'screeningRequest',
      args: [await newestScreenerRequest(USD_PRIME.depositScreener, screenedHolder)],
    });
    expect({ assets: asked.assets, maxFee: asked.maxFee }).toEqual({
      assets: usdc('1000'),
      maxFee: usdc('75'),
    });
  });
});

// Intent: the same decision record: an amount typed with no wallet is newer than a send its wallet had finished, and a
// send still running locks the form whatever was typed.
test('an amount typed with no wallet stays when the wallet that connects had declined an earlier one, and gives way to one still being sent', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await giveShares(whitelistedHolder, '600');
    await installWallet(page, whitelistedHolder);
    await page.goto(vaultPath);
    await connectWallet(page, whitelistedHolder);
    await waitForWalletRead(page, 'vault');
    const amount = page.getByTestId('usd-prime-withdrawal-amount');
    const submit = page.getByTestId('usd-prime-withdrawal-submit');
    const failure = page.getByTestId('usd-prime-withdrawal-failure');
    const typeWithNoWalletAndReconnect = async (shares: string) => {
      await disconnectWallet(page, whitelistedHolder);
      await amount.fill(shares);
      await connectWallet(page, whitelistedHolder);
      await waitForWalletRead(page, 'vault');
    };

    await amount.fill('200');
    await rejectNextTransaction(page);
    await submit.click();
    await expect(failure).toHaveText(
      'You declined the request in your wallet, so nothing was sent.'
    );
    await typeWithNoWalletAndReconnect('150');
    await expect(submit).toBeEnabled();
    await expect(amount).toHaveValue('150');
    await expect(failure).toHaveCount(0);

    const transactionsSent = () =>
      publicClient.getTransactionCount({ address: whitelistedHolder, blockTag: 'pending' });
    const sentBefore = await transactionsSent();
    await withMiningPaused(async () => {
      await submit.click();
      await expect.poll(transactionsSent).toBe(sentBefore + 1);
      await typeWithNoWalletAndReconnect('120');
      await expect(amount).toHaveValue('150');
      await expect(amount).toBeDisabled();
      await expect(submit).toBeDisabled();
      await testClient.mine({ blocks: 1 });
    });
    await expect(amount).toHaveValue('', { timeout: 60_000 });
    const ids = await vaultRedeemRequests(whitelistedHolder);
    expect(ids).toHaveLength(1);
    expect((await redeemRecord(ids[0])).amount).toBe(parseUnits('150', 18));
  });
});

// Intent: the same decision record: an amount asked with one wallet is never offered to another.
test('an amount typed with one wallet waits for that wallet and is not there for another', async ({
  page,
}) => {
  await installWallet(page, screenedHolder);
  await page.goto(vaultPath);
  await connectWallet(page, screenedHolder);
  await waitForWalletRead(page, 'screened');

  await askOnBothForms(page);
  await disconnectWallet(page, screenedHolder);
  await expectOnBothForms(page, ASKED);
  await connectWallet(page, screenedHolder);
  await waitForWalletRead(page, 'screened');
  await expectOnBothForms(page, ASKED);

  await moveWalletToAccount(page, whitelistedHolder);
  await waitForWalletRead(page, 'vault');
  await expectOnBothForms(page, NOTHING_ASKED);

  // Back to a wallet the page has read already, so nothing is waited for on the way.
  await askOnBothForms(page);
  await moveWalletToAccount(page, screenedHolder);
  await waitForWalletRead(page, 'screened');
  await expectOnBothForms(page, NOTHING_ASKED);

  await askOnBothForms(page);
  await disconnectWallet(page, screenedHolder);
  await pickAccountInWallet(page, whitelistedHolder);
  await connectWallet(page, whitelistedHolder);
  await waitForWalletRead(page, 'vault');
  await expectOnBothForms(page, NOTHING_ASKED);

  // Asked with no wallet connected, it waits for whichever connects next.
  await disconnectWallet(page, whitelistedHolder);
  await askOnBothForms(page);
  await pickAccountInWallet(page, screenedHolder);
  await connectWallet(page, screenedHolder);
  await waitForWalletRead(page, 'screened');
  await expectOnBothForms(page, ASKED);
});

// Intent: docs/decisions/2026-12-28-usd-prime-withdrawal-steps-show-the-check-before-a-wallet-connects.md.
test('with no wallet connected, the withdrawal steps describe a request that is checked first, and read the same once a checked wallet connects', async ({
  page,
}) => {
  await installWallet(page, screenedHolder);
  await page.goto(vaultPath);
  const steps = page.getByTestId('withdrawal-steps');
  const requestStep = steps.locator('[data-step="request"]');
  await expect(requestStep.getByTestId('withdrawal-step-title')).toHaveText('Request and check');
  await expect(requestStep).toContainText(
    'DiversiFi checks the request before it joins the vault’s queue. A screening fee is taken in shares, even if it is turned down.'
  );
  await expect(
    steps.locator('[data-step="settlement"]').getByTestId('withdrawal-step-cancel')
  ).toHaveText('Cannot be cancelled');
  await expect(steps.getByTestId('withdrawal-cancel')).toHaveText(
    'You can cancel until DiversiFi has checked the request, and get your shares back whole.'
  );
  const beforeConnecting = (await steps.textContent())!;

  await connectWallet(page, screenedHolder);
  await expect(page.getByTestId('usd-prime-actions')).toHaveAttribute('data-route', 'screened');
  await expect(steps).toHaveText(beforeConnecting);
});

/** The last paragraph of Expand details, about the requests of `wallets`, with the figures the contracts hold. */
const checkedRequestWords = async (wallets: string) => {
  const depositFee = await depositScreeningFee();
  const smallestDeposit = formatUnitsWithSymbol(usdc('100') + depositFee, 6, 'USDC', 'up');
  const smallestWithdrawal = formatUnitsWithSymbol(
    parseUnits('100', 18) + (await screeningFeeShares()),
    18,
    'DFiPRIMEUSD',
    'up'
  );
  return (
    `DiversiFi checks every request from ${wallets} before it enters the vault’s queue. ` +
    `Each checked deposit costs a screening fee of ${inUsdc(depositFee)} and each checked withdrawal ` +
    `${inUsdc(await withdrawalScreeningFee())}, taken even if the request is turned down. ` +
    `Checked deposits start at ${smallestDeposit} and checked withdrawals at ${smallestWithdrawal}, ` +
    'the vault’s minimums plus the screening fee. You can cancel a request until it has been checked.'
  );
};

// Intent: docs/decisions/2026-12-29-usd-prime-details-say-how-requests-are-handled-before-a-wallet-connects.md.
test('with no wallet connected, Expand details says whose requests are checked and what that costs, and a wallet that connects reads its own case', async ({
  page,
}) => {
  await onSnapshot(async () => {
    // Both fees go past the cents shown, so a smallest amount rounded down would be too small.
    await asTimelock({
      address: USD_PRIME.depositScreener,
      abi: usdPrimeDepositScreenerAbi,
      functionName: 'setScreeningFee',
      args: [usdc('1.333333')],
    });
    await asTimelock({
      address: USD_PRIME.withdrawalScreener,
      abi: usdPrimeWithdrawalScreenerAbi,
      functionName: 'setScreeningFee',
      args: [usdc('3.333333')],
    });
    await installWallet(page, screenedHolder);
    await page.goto(vaultPath);
    await page.getByText('Expand details', { exact: true }).click();
    const details = page.getByTestId('vault-info-details');
    const route = details.getByTestId('usd-prime-route');
    const withNoWallet = await checkedRequestWords('a wallet that is not on its approved list');
    await expect(route).toBeVisible();
    await expect(route).toHaveText(withNoWallet);
    await expect(details).not.toContainText('Connect a wallet');

    const releaseBalance = await holdBalanceRead(page, screenedHolder);
    await connectWallet(page, screenedHolder);
    await expect(page.getByTestId('usd-prime-requests-unread')).toBeVisible();
    await expect(route).toHaveText(withNoWallet);
    releaseBalance();
    await waitForWalletRead(page, 'screened');
    await expect(route).toHaveText(await checkedRequestWords('this wallet'));

    await disconnectWallet(page, screenedHolder);
    await expect(route).toHaveText(withNoWallet);
    await pickAccountInWallet(page, whitelistedHolder);
    await connectWallet(page, whitelistedHolder);
    await waitForWalletRead(page, 'vault');
    await expect(details).toHaveAttribute('open', '');
    await expect(route).toHaveCount(0);
  });
});

// Intent: docs/decisions/2026-12-18-usd-prime-settles-in-one-month-with-level-request-forms.md
test('the withdrawal steps say settlement takes one month, and the two request forms stand at one height', async ({
  page,
}) => {
  await page.goto(vaultPath);
  const settlementStep = page.getByTestId('withdrawal-steps').locator('[data-step="settlement"]');
  await expect(settlementStep.getByTestId('withdrawal-step-timing')).toHaveText('One month');
  await expect(settlementStep).toContainText(
    'The vault operator settles the queue in the order requests joined as capital becomes available.'
  );
  await expect(page.getByTestId('withdrawal-wait-typical')).toHaveText(
    'One month after the request.'
  );

  const deposit = page.getByTestId('usd-prime-deposit');
  const withdrawal = page.getByTestId('usd-prime-withdrawal');
  // The withdrawal form's one line more.
  await expect(withdrawal.getByTestId('usd-prime-withdrawal-available')).toBeVisible();
  const depositBox = (await deposit.boundingBox())!;
  const withdrawalBox = (await withdrawal.boundingBox())!;
  expect(depositBox.y).toBe(withdrawalBox.y);
  expect(depositBox.height).toBe(withdrawalBox.height);
  const topOf = async (line: Locator) => (await line.boundingBox())!.y;
  // A wallet not yet connected sees each form's note above its button.
  for (const part of ['blocker', 'submit']) {
    expect(await topOf(deposit.getByTestId(`usd-prime-deposit-${part}`))).toBe(
      await topOf(withdrawal.getByTestId(`usd-prime-withdrawal-${part}`))
    );
  }
});

/** A share amount as the page is to write it, two decimals rounded down, worked out apart from the page's formatter. */
const shareFigure = (units: bigint) => {
  const hundredths = units / 10n ** 16n;
  return `${(hundredths / 100n).toLocaleString('en-US')}.${(hundredths % 100n).toString().padStart(2, '0')}`;
};

const expectLoadedLogo = async (line: Locator, logo: string) => {
  const image = line.locator('img');
  await expect(image).toHaveAttribute('src', logo);
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
};

// Intent: docs/decisions/2026-12-12-usd-prime-page-says-shares-with-logos-and-shows-no-description.md
test('the page sits under Vaults, has no description box, and its forms name what is typed beside its logo', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await giveShares(whitelistedHolder, '800');
    await openConnected(page, vaultPath, whitelistedHolder);
    const menu = page.getByRole('navigation', { name: 'sections' });
    await expect(menu.getByRole('list', { name: 'vaults', exact: true })).toContainText(
      'USD Prime'
    );
    // Nothing sits between the title and the Vault info bar, an empty panel included.
    await expect(page.getByTestId('vault-page').locator(':scope > div').nth(1)).toHaveAttribute(
      'data-testid',
      'vault-info'
    );

    const deposit = page.getByTestId('usd-prime-deposit');
    const withdrawal = page.getByTestId('usd-prime-withdrawal');
    await expect(deposit.locator('p', { hasText: /^Request deposit$/ })).toBeVisible();
    await expect(withdrawal.locator('p', { hasText: /^Request withdrawal$/ })).toBeVisible();

    for (const [form, testId, logo] of [
      [deposit, 'usd-prime-deposit', '/currencies/usdc.png'],
      [withdrawal, 'usd-prime-withdrawal', '/brand/usd-prime-share.svg'],
    ] as const) {
      for (const line of [
        form.locator('span', { hasText: /^Amount in / }).first(),
        form.locator('span', { hasText: /^You hold / }).first(),
        form.getByTestId(`${testId}-minimum`),
      ]) {
        await expectLoadedLogo(line, logo);
      }
    }
    const held = shareFigure(await balanceOf(vault, whitelistedHolder));
    await expect(withdrawal).toContainText('Amount in shares');
    await expect(withdrawal).toContainText(`You hold ${held} shares`);
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-minimum')).toHaveText(
      'Minimum 100.00 shares'
    );

    for (const [amount, said] of [
      ['1', 'Withdrawals start at 100.00 shares'],
      ['900', `That is more than the ${held} shares you hold.`],
      ['100.0000000000000000001', 'This token has 18 decimal places'],
      ['200', 'Expected USDC received'],
    ]) {
      await withdrawal.getByTestId('usd-prime-withdrawal-amount').fill(amount);
      await expect(withdrawal).toContainText(said);
      expect(await withdrawal.textContent()).not.toContain('DFiPRIMEUSD');
    }

    await deposit.getByTestId('usd-prime-deposit-amount').fill('200');
    const received = deposit.getByTestId('usd-prime-deposit-expected-received');
    await expect(received).toHaveText(/^[\d,]+\.\d{2} shares$/);
    await expectLoadedLogo(received, '/brand/usd-prime-share.svg');
    await deposit.getByTestId('usd-prime-deposit-info').hover();
    const popUp = deposit.getByTestId('usd-prime-deposit-info-text');
    await expect(popUp).toBeVisible();
    await expect(popUp).toContainText('you then claim your shares here.');
    expect(await deposit.textContent()).not.toContain('DFiPRIMEUSD');
  });
});

/**
 * Sends a request form's next transaction, then cancels it as a wallet does: nothing to itself at the same nonce
 * and a higher fee, once the page has seen the first one waiting.
 */
const sendThenCancel = async (
  page: Page,
  holder: Address,
  direction: 'deposit' | 'withdrawal' = 'withdrawal'
) => {
  const form = page.getByTestId(`usd-prime-${direction}`);
  await form.getByTestId(`usd-prime-${direction}-amount`).fill('200');
  await expect(form.getByTestId(`usd-prime-${direction}-expected-fee`)).not.toHaveText('-');
  await withMiningPaused(async () => {
    const seenWaiting = page.waitForResponse(
      async (response) =>
        (response.request().postData() ?? '').includes('eth_getTransactionByHash') &&
        (await response.json()).result != null
    );
    await form.getByTestId(`usd-prime-${direction}-submit`).click();
    await seenWaiting;
    await createWalletClient({
      account: holder,
      chain: hardhat,
      transport: http(RPC_URL),
    }).sendTransaction({
      to: holder,
      value: 0n,
      nonce: await publicClient.getTransactionCount({ address: holder }),
      maxFeePerGas: parseGwei('500'),
      maxPriorityFeePerGas: parseGwei('100'),
    });
    await testClient.mine({ blocks: 1 });
  });
};

// Intent: the same decision record, for the lines a sent transaction can leave on a form.
test('a cancelled share approval or withdrawal request is named on the form without the share token code', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await giveShares(screenedHolder, '800');
    await openConnected(page, vaultPath, screenedHolder);
    const form = page.getByTestId('usd-prime-withdrawal');
    await sendThenCancel(page, screenedHolder);
    await expect(form.getByTestId('usd-prime-withdrawal-failure')).toHaveText(
      'Your share approval was cancelled from your wallet before it confirmed, so it did not happen.'
    );
    expect(await form.textContent()).not.toContain('DFiPRIMEUSD');
  });
});

test('a cancelled whitelisted withdrawal request is named on the form without the share token code', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await giveShares(whitelistedHolder, '800');
    await openConnected(page, vaultPath, whitelistedHolder);
    const form = page.getByTestId('usd-prime-withdrawal');
    await sendThenCancel(page, whitelistedHolder);
    await expect(form.getByTestId('usd-prime-withdrawal-failure')).toHaveText(
      'Your withdrawal request was cancelled from your wallet before it confirmed, so it did not happen.'
    );
    expect(await form.textContent()).not.toContain('DFiPRIMEUSD');
  });
});

test('a cancelled whitelisted deposit request is named on the form without the share token code', async ({
  page,
}) => {
  await onSnapshot(async () => {
    // Approved ahead, so the transaction the wallet cancels is the request itself.
    await sendAs(whitelistedHolder, {
      address: USD_PRIME.usdc,
      abi: erc20Abi,
      functionName: 'approve',
      args: [vault, usdc('200')],
    });
    await openConnected(page, vaultPath, whitelistedHolder);
    const form = page.getByTestId('usd-prime-deposit');
    await sendThenCancel(page, whitelistedHolder, 'deposit');
    await expect(form.getByTestId('usd-prime-deposit-failure')).toHaveText(
      'Your deposit request was cancelled from your wallet before it confirmed, so it did not happen.'
    );
    expect(await form.textContent()).not.toContain('DFiPRIMEUSD');
  });
});

test('a whitelisted deposit request is settled by the operator and claimed as shares', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await openConnected(page, vaultPath, whitelistedHolder);
    await expect(page.getByTestId('usd-prime-actions')).toHaveAttribute('data-route', 'vault');

    const deposit = page.getByTestId('usd-prime-deposit');
    // Dust is refused before anything is sent: one unit is under the vault's minimum.
    await deposit.getByTestId('usd-prime-deposit-amount').fill('0.000001');
    await expect(deposit.getByTestId('usd-prime-deposit-blocker')).toContainText(
      'Deposits start at 100.00 USDC'
    );
    await expect(deposit.getByTestId('usd-prime-deposit-submit')).toBeDisabled();

    // The expected fee is the lens's quote, and the approval is for exactly the amount, said first.
    await deposit.getByTestId('usd-prime-deposit-amount').fill('600');
    const expectedFee = await quotedDepositFee(usdc('600'));
    await expect(deposit.getByTestId('usd-prime-deposit-expected-fee')).toHaveText(
      inUsdc(expectedFee)
    );
    // The max fee is set automatically to twice the expected fee and sits in the expected fee's info pop-up, not on
    // the form.
    await expect(deposit.getByTestId('usd-prime-deposit-max-fee-value')).toBeHidden();
    await deposit.getByTestId('usd-prime-deposit-fee-info').click();
    await expect(deposit.getByTestId('usd-prime-deposit-max-fee-value')).toHaveText(
      inUsdc(expectedFee * 2n)
    );
    await expect(deposit.getByTestId('usd-prime-deposit-max-fee')).toHaveCount(0);
    await expect(deposit.getByTestId('usd-prime-deposit-approval')).toContainText(
      'approves exactly 600.00 USDC'
    );
    await expect(deposit.getByTestId('usd-prime-deposit-submit')).toHaveText(
      'Approve and request deposit'
    );

    const usdcBefore = await balanceOf(USD_PRIME.usdc, whitelistedHolder);
    await request(page, 'usd-prime-deposit', '600');
    expect(await balanceOf(USD_PRIME.usdc, whitelistedHolder)).toBe(usdcBefore - usdc('600'));
    // The approval was exactly what the request spent.
    expect(
      await publicClient.readContract({
        address: USD_PRIME.usdc,
        abi: erc20Abi,
        functionName: 'allowance',
        args: [whitelistedHolder, vault],
      })
    ).toBe(0n);
    const row = requestRows(page).first();
    await expect(row).toHaveAttribute('data-status', 'queued');
    await expect(row.getByTestId('usd-prime-request-status')).toHaveText(
      'Waiting in the vault’s queue'
    );

    await settleDeposits();
    await expect(row).toHaveAttribute('data-status', 'settled', { timeout: 45_000 });
    // The row points to the claim button, which sits above the wallet's requests (`docs/decisions/2026-12-13-usd-prime-page-words-match-what-the-contracts-do.md`).
    await expect(row).toContainText('Claim it above.');
    const claimButton = await page.getByTestId('usd-prime-claim-shares').boundingBox();
    const rowBox = await row.boundingBox();
    expect(claimButton!.y + claimButton!.height).toBeLessThan(rowBox!.y);
    const claimable = await publicClient.readContract({
      address: vault,
      abi: coreAbi,
      functionName: 'maxMint',
      args: [whitelistedHolder],
    });
    expect(claimable).toBeGreaterThan(0n);
    await expect(page.getByTestId('usd-prime-claimable-shares')).toHaveText(
      formatUnitsWithSymbol(claimable, 18, 'DFiPRIMEUSD')
    );
    await page.getByTestId('usd-prime-claim-shares').click();
    await expect(page.getByTestId('usd-prime-claim-shares')).toHaveCount(0, { timeout: 60_000 });
    expect(await balanceOf(vault, whitelistedHolder)).toBe(claimable);
    await expect(row).toContainText('Claimed.');
    // Your deposits shows what the claimed shares are worth in USDC.
    const claimedSharesInUsdc = await publicClient.readContract({
      address: vault,
      abi: coreAbi,
      functionName: 'convertToAssets',
      args: [claimable],
    });
    await expect(page.getByTestId('vault-page-position')).toHaveText(inUsdc(claimedSharesInUsdc));
  });
});

test('a screened deposit shows its screening fee and maximum fee, and once approved is settled and claimed at the vault', async ({
  page,
}) => {
  await onSnapshot(async () => {
    // A percentage fee, so a quote on the full amount differs from one on what the screening fee leaves.
    await setFees({ depositFeeWad: parseUnits('0.01', 18) });
    await openConnected(page, vaultPath, screenedHolder);
    await waitForWalletRead(page, 'screened');
    await expect(page.getByTestId('usd-prime-route')).toContainText(
      'taken even if the request is turned down'
    );

    const form = page.getByTestId('usd-prime-deposit');
    const screeningFee = await depositScreeningFee();
    // The smallest checked deposit is the vault's minimum plus the screening fee; the reason is behind the info icon.
    await expect(form.getByTestId('usd-prime-deposit-minimum')).toHaveText(
      `Minimum ${inUsdc(usdc('100') + screeningFee)}`
    );
    await expect(form.getByTestId('usd-prime-deposit-info-text')).toContainText(
      'the vault’s minimum of 100.00 USDC plus the screening fee'
    );
    await form.getByTestId('usd-prime-deposit-amount').fill('100');
    await expect(form.getByTestId('usd-prime-deposit-blocker')).toContainText('Deposits start at');

    await form.getByTestId('usd-prime-deposit-amount').fill('400');
    const vaultFee = await quotedDepositFee(usdc('400') - screeningFee);
    expect(inUsdc(vaultFee)).not.toBe(inUsdc(await quotedDepositFee(usdc('400'))));
    await expect(form.getByTestId('usd-prime-deposit-expected-fee')).toHaveText(
      inUsdc(screeningFee + vaultFee)
    );
    // Beneath the minimum and the fee, the shares what is left after fees buys at today's price. The amount has a part
    // of a cent in it, so a figure rounded any way but down would read differently.
    await form.getByTestId('usd-prime-deposit-amount').fill('400.009');
    const expectedShares = await publicClient.readContract({
      address: vault,
      abi: coreAbi,
      functionName: 'convertToShares',
      args: [
        usdc('400.009') - screeningFee - (await quotedDepositFee(usdc('400.009') - screeningFee)),
      ],
    });
    await expect(form.getByTestId('usd-prime-deposit-expected-received')).toHaveText(
      `${shareFigure(expectedShares)} shares`
    );
    await form.getByTestId('usd-prime-deposit-amount').fill('400');
    await form.getByTestId('usd-prime-deposit-fee-info').click();
    await expect(form.getByTestId('usd-prime-deposit-fee-info-text')).toContainText(
      'handed back to you, less the screening fee'
    );
    // Modify, in the pop-up, opens the max fee's field. A max fee below today's fee would only be handed straight
    // back, so it is refused.
    await form.getByTestId('usd-prime-deposit-max-fee-modify').click();
    await form.getByTestId('usd-prime-deposit-max-fee').fill('1');
    await expect(form.getByTestId('usd-prime-deposit-blocker')).toContainText(
      'below today’s expected fee'
    );
    await expect(form.getByTestId('usd-prime-deposit-submit')).toBeDisabled();

    await form.getByTestId('usd-prime-deposit-max-fee').fill('20');
    // The pressed pop-up stays open over the submit button until Escape or a press outside it.
    await page.keyboard.press('Escape');
    await request(page, 'usd-prime-deposit', '400');
    const row = requestRows(page).first();
    await expect(row).toHaveAttribute('data-status', 'screening');
    await expect(row.getByTestId('usd-prime-request-status')).toHaveText('Waiting to be checked');
    await expect(row.getByTestId('usd-prime-request-ahead')).toHaveText(
      'Nothing is ahead of it: it is the next to be checked.'
    );
    await expect(row).toContainText(`Most it accepts in fees: ${inUsdc(usdc('20'))}`);
    // Not checked yet, so not called checked (`docs/decisions/2026-12-13-usd-prime-page-words-match-what-the-contracts-do.md`).
    await expect(row).toContainText('Deposit of 400.00 USDC');
    await expect(row).not.toContainText('400.00 USDC, checked');
    const requestedAt = (await publicClient.getBlock()).timestamp;
    await expect(row.getByTestId('usd-prime-request-time')).toHaveText(momentText(requestedAt));

    // The check comes two hours later, so its time reads differently from the time the wallet asked.
    await testClient.increaseTime({ seconds: 2 * 3_600 });
    await asOperator({
      address: USD_PRIME.depositScreener,
      abi: screenerAbi,
      functionName: 'approve',
      args: [await newestScreenerRequest(USD_PRIME.depositScreener, screenedHolder)],
    });
    const approvedAt = (await publicClient.getBlock()).timestamp;
    expect(momentText(approvedAt)).not.toBe(momentText(requestedAt));
    // Approved, it waits in the vault's queue, can no longer be cancelled, and reads as the wallet made it: checked
    // now, and still requested when the wallet asked.
    await expect(row).toHaveAttribute('data-status', 'queued', { timeout: 45_000 });
    await expect(row.getByTestId('usd-prime-request-cancel')).toHaveCount(0);
    await expect(row).toContainText('Deposit of 400.00 USDC, checked');
    await expect(row.getByTestId('usd-prime-request-time')).toHaveText(momentText(requestedAt));
    await expect(row).toContainText('waiting 2 hours so far');
    await expect(row.getByTestId('usd-prime-request-screening')).toContainText(
      `a screening fee of ${inUsdc(screeningFee)} was kept, and ${inUsdc(usdc('400') - screeningFee)} entered the vault’s queue`
    );

    await settleDeposits();
    await expect(row).toHaveAttribute('data-status', 'settled', { timeout: 45_000 });
    await expect(row).toContainText('and the screening fee above');
    const claimable = await publicClient.readContract({
      address: vault,
      abi: coreAbi,
      functionName: 'maxMint',
      args: [screenedHolder],
    });
    await page.getByTestId('usd-prime-claim-shares').click();
    await expect(page.getByTestId('usd-prime-claim-shares')).toHaveCount(0, { timeout: 60_000 });
    expect(await balanceOf(vault, screenedHolder)).toBe(claimable);
  });
});

test('a screened deposit the operator rejects keeps only the screening fee', async ({ page }) => {
  await onSnapshot(async () => {
    await openConnected(page, vaultPath, screenedHolder);
    const before = await balanceOf(USD_PRIME.usdc, screenedHolder);
    await request(page, 'usd-prime-deposit', '200');
    await asOperator({
      address: USD_PRIME.depositScreener,
      abi: screenerAbi,
      functionName: 'reject',
      args: [await newestScreenerRequest(USD_PRIME.depositScreener, screenedHolder)],
    });
    const screeningFee = await depositScreeningFee();
    const row = requestRows(page).first();
    await expect(row).toHaveAttribute('data-status', 'rejected', { timeout: 45_000 });
    await expect(row.getByTestId('usd-prime-request-status')).toHaveText(
      'Turned down at screening; the screening fee was kept'
    );
    await expect(row.getByTestId('usd-prime-request-rejected')).toHaveText(
      `Screening fee kept: ${inUsdc(screeningFee)}. The rest was returned to you.`
    );
    expect(await balanceOf(USD_PRIME.usdc, screenedHolder)).toBe(before - screeningFee);
  });
});

// A check compares the max fee with the screening fee alone, then keeps that fee; the vault compares what is left of the
// max fee with its own fee only at settlement (dfi-vaults' `docs/reference/usd-prime-fees.md`, "The maximum fee"). So a
// request returned by the vault has paid the screening fee, and one returned at its check has paid nothing.
test('a screened deposit whose fee is above its max fee at settlement comes back less the screening fee, as its form says', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await openConnected(page, vaultPath, screenedHolder);
    await expectMaxFeeWords(
      page,
      'usd-prime-deposit',
      'If it is above your max fee, your request is handed back to you, less the screening fee.'
    );
    const usdcBefore = await balanceOf(USD_PRIME.usdc, screenedHolder);
    await request(page, 'usd-prime-deposit', '1000');
    await asOperator({
      address: USD_PRIME.depositScreener,
      abi: screenerAbi,
      functionName: 'approve',
      args: [await newestScreenerRequest(USD_PRIME.depositScreener, screenedHolder)],
    });
    await setFees({ flatDepositFee: usdc('50') });
    await settleDeposits();

    const screeningFee = await depositScreeningFee();
    expect(screeningFee).toBeGreaterThan(0n);
    expect(await balanceOf(USD_PRIME.usdc, screenedHolder)).toBe(usdcBefore - screeningFee);
    const row = requestRows(page).first();
    await expect(row).toHaveAttribute('data-status', 'returned', { timeout: 45_000 });
    await expect(row.getByTestId('usd-prime-request-status')).toHaveText(
      'Handed back, less the screening fee'
    );
    await expect(row.getByTestId('usd-prime-request-screening')).toContainText(
      `a screening fee of ${inUsdc(screeningFee)} was kept`
    );
  });
});

test('a screened withdrawal whose fee is above its max fee at settlement comes back less the screening fee, as its form says', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await giveShares(screenedHolder, '800');
    await openConnected(page, vaultPath, screenedHolder);
    await expectMaxFeeWords(
      page,
      'usd-prime-withdrawal',
      'If it is above your max fee, your request is handed back to you, less the screening fee.'
    );
    const sharesBefore = await balanceOf(vault, screenedHolder);
    await request(page, 'usd-prime-withdrawal', '500');
    const screenerRequestId = await newestScreenerRequest(
      USD_PRIME.withdrawalScreener,
      screenedHolder
    );
    await asOperator({
      address: USD_PRIME.withdrawalScreener,
      abi: screenerAbi,
      functionName: 'approve',
      args: [screenerRequestId],
    });
    await setFees({ flatWithdrawalFee: usdc('50') });
    await settleRedemptions();

    const { screeningFeeShares } = await publicClient.readContract({
      address: USD_PRIME.withdrawalScreener,
      abi: usdPrimeWithdrawalScreenerAbi,
      functionName: 'screeningRequest',
      args: [screenerRequestId],
    });
    expect(screeningFeeShares).toBeGreaterThan(0n);
    expect(await balanceOf(vault, screenedHolder)).toBe(sharesBefore - screeningFeeShares);
    const row = requestRows(page).first();
    await expect(row).toHaveAttribute('data-status', 'returned', { timeout: 45_000 });
    await expect(row.getByTestId('usd-prime-request-status')).toHaveText(
      'Handed back, less the screening fee'
    );
  });
});

test('a whitelisted deposit whose fee is above its max fee at settlement comes back whole, as its form says', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await openConnected(page, vaultPath, whitelistedHolder);
    await expectMaxFeeWords(
      page,
      'usd-prime-deposit',
      'If it is above your max fee, your whole request is handed back to you, untouched.'
    );
    const usdcBefore = await balanceOf(USD_PRIME.usdc, whitelistedHolder);
    await request(page, 'usd-prime-deposit', '1000');
    await setFees({ flatDepositFee: usdc('50') });
    await settleDeposits();

    expect(await balanceOf(USD_PRIME.usdc, whitelistedHolder)).toBe(usdcBefore);
    const row = requestRows(page).first();
    await expect(row).toHaveAttribute('data-status', 'returned', { timeout: 45_000 });
    await expect(row.getByTestId('usd-prime-request-status')).toHaveText(
      'Handed back whole, with no fee'
    );
  });
});

test('a screened deposit whose max fee is below the screening fee at its check comes back whole, and its row says so', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await openConnected(page, vaultPath, screenedHolder);
    const usdcBefore = await balanceOf(USD_PRIME.usdc, screenedHolder);
    await request(page, 'usd-prime-deposit', '1000');
    await asTimelock({
      address: USD_PRIME.depositScreener,
      abi: usdPrimeDepositScreenerAbi,
      functionName: 'setScreeningFee',
      args: [usdc('50')],
    });
    await asOperator({
      address: USD_PRIME.depositScreener,
      abi: screenerAbi,
      functionName: 'approve',
      args: [await newestScreenerRequest(USD_PRIME.depositScreener, screenedHolder)],
    });

    expect(await balanceOf(USD_PRIME.usdc, screenedHolder)).toBe(usdcBefore);
    const row = requestRows(page).first();
    await expect(row).toHaveAttribute('data-status', 'returned', { timeout: 45_000 });
    await expect(row.getByTestId('usd-prime-request-status')).toHaveText(
      'Handed back whole, with no fee'
    );
  });
});

// The deposit screener refuses a deposit whose rest, after the screening fee, the vault's deposit fee would use up
// (dfi-vaults' `docs/decisions/2026-12-13-usd-prime-screened-requests-must-outweigh-their-fees.md`). The form refuses one
// itself at the fee it last read, so the contract's refusal reaches a saver when the fee rises after the press.
test('a screened deposit the vault’s fee outgrows while the wallet’s USDC approval confirms is refused in plain words, and takes no USDC', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await openConnected(page, vaultPath, screenedHolder);
    const form = page.getByTestId('usd-prime-deposit');
    const usdcBefore = await balanceOf(USD_PRIME.usdc, screenedHolder);
    const screeningFee = await depositScreeningFee();
    const leftByScreeningFee = usdc('150');
    await form
      .getByTestId('usd-prime-deposit-amount')
      .fill(formatUnits(leftByScreeningFee + screeningFee, 6));
    await expect(form.getByTestId('usd-prime-deposit-expected-fee')).toHaveText(
      inUsdc(screeningFee + (await quotedDepositFee(leftByScreeningFee)))
    );

    const waitingTransactions = async () => (await testClient.getTxpoolStatus()).pending;
    await withMiningPaused(async () => {
      await form.getByTestId('usd-prime-deposit-submit').click();
      await expect.poll(waitingTransactions).toBe(1);
      // One block holds the USDC approval and the fee rise, so the page checks the request only once the fee is all
      // that the screening fee leaves of the deposit.
      const feeRise = setFees({ flatDepositFee: leftByScreeningFee });
      await expect.poll(waitingTransactions).toBe(2);
      await testClient.mine({ blocks: 1 });
      await feeRise;
    });

    await expect(form.getByTestId('usd-prime-deposit-failure')).toHaveText(
      'This request is worth no more than its fees, so it didn’t go through.'
    );
    expect(await balanceOf(USD_PRIME.usdc, screenedHolder)).toBe(usdcBefore);
    const [, requestsMade] = await publicClient.readContract({
      address: USD_PRIME.depositScreener,
      abi: screenerAbi,
      functionName: 'requestsOf',
      args: [screenedHolder, 0n, 0n],
    });
    expect(requestsMade).toBe(0n);
  });
});

test('a whitelisted withdrawal request is settled by the operator and claimed as USDC', async ({
  page,
}) => {
  await onSnapshot(async () => {
    // Part of a cent past whole shares, so the balance has more decimals than the form shows.
    await giveShares(whitelistedHolder, '800.123456');
    await openConnected(page, vaultPath, whitelistedHolder);
    const steps = page.getByTestId('withdrawal-steps');
    await expect(steps.locator('[data-step="request"]')).toHaveAttribute('data-here', 'true');

    const shares = await balanceOf(vault, whitelistedHolder);
    const cents = shares / 10n ** 16n;
    expect(cents * 10n ** 16n).not.toBe(shares);
    // Max fills the balance as the form shows it, two decimals rounded down, and sends every share it picked, even once
    // the balance is read again with more in it (`docs/decisions/2026-12-13-usd-prime-page-words-match-what-the-contracts-do.md`).
    const withdrawal = page.getByTestId('usd-prime-withdrawal');
    await withdrawal.getByRole('button', { name: 'Max', exact: true }).click();
    const shownByMax = `${cents / 100n}.${(cents % 100n).toString().padStart(2, '0')}`;
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-amount')).toHaveValue(shownByMax);
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-held-note')).toHaveCount(0);
    const expectedFee = withdrawal.getByTestId('usd-prime-withdrawal-expected-fee');
    await expect(expectedFee).not.toHaveText('-');
    const feeForMax = await expectedFee.textContent();
    await giveShares(whitelistedHolder, '100');
    const sharesAfterTopUp = await balanceOf(vault, whitelistedHolder);
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-balance')).toHaveText(
      formatHeldAmount(sharesAfterTopUp, 18),
      { timeout: 45_000 }
    );
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-amount')).toHaveValue(shownByMax);
    await expect(expectedFee).toHaveText(feeForMax!);
    // The owner requests its own shares at the vault, so no approval is asked for.
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-approval')).toHaveCount(0);
    await withdrawal.getByTestId('usd-prime-withdrawal-submit').click();
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-amount')).toHaveValue('', {
      timeout: 60_000,
    });
    expect(await balanceOf(vault, whitelistedHolder)).toBe(sharesAfterTopUp - shares);
    const row = requestRows(page).filter({ hasText: 'Withdrawal of' }).first();
    await expect(row).toHaveAttribute('data-status', 'queued');
    const settlementStep = steps.locator('[data-step="settlement"]');
    await expect(settlementStep).toHaveAttribute('data-here', 'true');

    // Taken off the approved list, the wallet's next request would be checked first, but this one is already in the
    // vault's queue and can still be cancelled, which the steps say as its Cancel button does (`docs/decisions/2026-12-13-usd-prime-page-words-match-what-the-contracts-do.md`).
    await setWhitelisted(whitelistedHolder, false);
    await expect(page.getByTestId('usd-prime-actions')).toHaveAttribute('data-route', 'screened', {
      timeout: 45_000,
    });
    await expect(row.getByTestId('usd-prime-request-cancel')).toBeVisible();
    await expect(settlementStep.getByTestId('withdrawal-step-cancel')).toHaveCount(0);
    await expect(
      steps.locator('[data-step="request"] [data-testid="withdrawal-step-title"]')
    ).toHaveText('Request');
    await setWhitelisted(whitelistedHolder, true);
    await expect(page.getByTestId('usd-prime-actions')).not.toHaveAttribute(
      'data-route',
      'screened',
      {
        timeout: 45_000,
      }
    );

    await settleRedemptions();
    await expect(row).toHaveAttribute('data-status', 'settled', { timeout: 45_000 });
    await expect(steps.locator('[data-step="claim"]')).toHaveAttribute('data-here', 'true');
    const claimable = await publicClient.readContract({
      address: vault,
      abi: coreAbi,
      functionName: 'maxWithdraw',
      args: [whitelistedHolder],
    });
    await expect(page.getByTestId('usd-prime-claimable-assets')).toHaveText(inUsdc(claimable));
    const usdcBefore = await balanceOf(USD_PRIME.usdc, whitelistedHolder);
    await page.getByTestId('usd-prime-claim-assets').click();
    await expect(page.getByTestId('usd-prime-claim-assets')).toHaveCount(0, { timeout: 60_000 });
    expect(await balanceOf(USD_PRIME.usdc, whitelistedHolder)).toBe(usdcBefore + claimable);
  });
});

test('a screened withdrawal approves its shares to the screener, then is settled and claimed at the vault', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await giveShares(screenedHolder, '800');
    await openConnected(page, vaultPath, screenedHolder);
    await expect(page.getByTestId('usd-prime-actions')).toHaveAttribute('data-route', 'screened');

    const withdrawal = page.getByTestId('usd-prime-withdrawal');
    await withdrawal.getByRole('button', { name: 'Max', exact: true }).click();
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-expected-fee')).not.toHaveText('-');
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-approval')).toContainText(
      'the screening contract'
    );
    await withdrawal.getByTestId('usd-prime-withdrawal-submit').click();
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-amount')).toHaveValue('', {
      timeout: 60_000,
    });
    expect(
      await publicClient.readContract({
        address: vault,
        abi: erc20Abi,
        functionName: 'allowance',
        args: [screenedHolder, USD_PRIME.withdrawalScreener],
      })
    ).toBe(0n);
    const row = requestRows(page).first();
    await expect(row).toHaveAttribute('data-status', 'screening');
    // Waiting to be checked, it can still be cancelled: the steps mark it on the step that covers the check, which
    // does not say it cannot be cancelled, and its row does not call it checked (`docs/decisions/2026-12-13-usd-prime-page-words-match-what-the-contracts-do.md`).
    const steps = page.getByTestId('withdrawal-steps');
    const requestStep = steps.locator('[data-step="request"]');
    const settlementStep = steps.locator('[data-step="settlement"]');
    await expect(row.getByTestId('usd-prime-request-cancel')).toBeVisible();
    await expect(row).not.toContainText(', checked');
    await expect(requestStep).toHaveAttribute('data-here', 'true');
    await expect(requestStep.getByTestId('withdrawal-step-title')).toHaveText('Request and check');
    await expect(requestStep.getByTestId('withdrawal-step-cancel')).toHaveCount(0);
    await expect(settlementStep).toHaveAttribute('data-here', 'false');

    await asOperator({
      address: USD_PRIME.withdrawalScreener,
      abi: screenerAbi,
      functionName: 'approve',
      args: [await newestScreenerRequest(USD_PRIME.withdrawalScreener, screenedHolder)],
    });
    await expect(row).toHaveAttribute('data-status', 'queued', { timeout: 45_000 });
    // Checked, it can no longer be cancelled, and the step it is on says so.
    await expect(row.getByTestId('usd-prime-request-cancel')).toHaveCount(0);
    await expect(row).toContainText(', checked');
    await expect(settlementStep).toHaveAttribute('data-here', 'true');
    await expect(settlementStep.getByTestId('withdrawal-step-cancel')).toHaveText(
      'Cannot be cancelled'
    );
    await expect(requestStep).toHaveAttribute('data-here', 'false');
    await settleRedemptions();
    await expect(row).toHaveAttribute('data-status', 'settled', { timeout: 45_000 });
    const usdcBefore = await balanceOf(USD_PRIME.usdc, screenedHolder);
    await page.getByTestId('usd-prime-claim-assets').click();
    await expect(page.getByTestId('usd-prime-claim-assets')).toHaveCount(0, { timeout: 60_000 });
    expect(await balanceOf(USD_PRIME.usdc, screenedHolder)).toBeGreaterThan(usdcBefore);
  });
});

test('a screened deposit can be cancelled until it is checked, and comes back whole', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await openConnected(page, vaultPath, screenedHolder);
    const before = await balanceOf(USD_PRIME.usdc, screenedHolder);
    await request(page, 'usd-prime-deposit', '300');
    const row = requestRows(page).first();
    await expect(row).toHaveAttribute('data-status', 'screening');
    expect(await balanceOf(USD_PRIME.usdc, screenedHolder)).toBe(before - usdc('300'));
    await row.getByTestId('usd-prime-request-cancel').click();
    await expect(row).toHaveAttribute('data-status', 'cancelled', { timeout: 60_000 });
    await expect(row.getByTestId('usd-prime-request-cancel')).toHaveCount(0);
    expect(await balanceOf(USD_PRIME.usdc, screenedHolder)).toBe(before);
    // Cancelled before its check, it was never checked (`docs/decisions/2026-12-13-usd-prime-page-words-match-what-the-contracts-do.md`).
    await expect(row).toContainText('Deposit of 300.00 USDC');
    await expect(row).not.toContainText('300.00 USDC, checked');
  });
});

test('a screened withdrawal can be cancelled until it is checked, comes back whole, and is never called checked', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await giveShares(screenedHolder, '800');
    await openConnected(page, vaultPath, screenedHolder);
    const before = await balanceOf(vault, screenedHolder);
    await request(page, 'usd-prime-withdrawal', '300');
    const row = requestRows(page).filter({ hasText: 'Withdrawal of' }).first();
    await expect(row).toHaveAttribute('data-status', 'screening');
    expect(await balanceOf(vault, screenedHolder)).toBeLessThan(before);
    await row.getByTestId('usd-prime-request-cancel').click();
    await expect(row).toHaveAttribute('data-status', 'cancelled', { timeout: 60_000 });
    expect(await balanceOf(vault, screenedHolder)).toBe(before);
    // Cancelled before its check, it was never checked (`docs/decisions/2026-12-13-usd-prime-page-words-match-what-the-contracts-do.md`).
    await expect(row).toContainText('Withdrawal of 300.00');
    await expect(row).not.toContainText(', checked');
  });
});

// With no withdrawal open, Cancelling gives the next request's rule. A request set aside while its wallet is frozen does
// not move until it is requeued and cannot be cancelled, so no step says the wallet is there and Cancelling points to its
// row, not to the next request's rule
// (`docs/decisions/2026-12-13-usd-prime-page-words-match-what-the-contracts-do.md`).
test('a frozen wallet’s withdrawal cannot be cancelled on its row or in the steps, and once held aside is marked at no step', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await giveShares(whitelistedHolder, '300');
    await openConnected(page, vaultPath, whitelistedHolder);
    await expect(page.getByTestId('usd-prime-actions')).toHaveAttribute('data-route', 'vault');
    const cancelling = page.getByTestId('withdrawal-cancel');
    const directRule =
      'You can cancel until the request is settled, and get your shares back whole.';
    await expect(cancelling).toHaveText(directRule);
    await request(page, 'usd-prime-withdrawal', '200');
    const steps = page.getByTestId('withdrawal-steps');
    const settlementStep = steps.locator('[data-step="settlement"]');
    await expect(settlementStep).toHaveAttribute('data-here', 'true');
    await expect(settlementStep.getByTestId('withdrawal-step-cancel')).toHaveCount(0);
    const requestId = await newestVaultRedeemRequest(whitelistedHolder);
    const row = page.locator(`[data-request-key="vault-withdrawal-${requestId}"]`);
    await expect(row.getByTestId('usd-prime-request-cancel')).toBeVisible();
    await expect(cancelling).toHaveText(directRule);

    await asOperator({
      address: vault,
      abi: coreAbi,
      functionName: 'setFrozen',
      args: [whitelistedHolder, true],
    });
    await expect(page.getByTestId('usd-prime-frozen')).toBeVisible({ timeout: 45_000 });
    await expect(row.getByTestId('usd-prime-request-cancel')).toHaveCount(0);
    await expect(settlementStep.getByTestId('withdrawal-step-cancel')).toHaveText(
      'Cannot be cancelled'
    );
    await expect(cancelling).toHaveText(
      'Each request shows Cancel while it can still be cancelled.'
    );
    await asOperator({
      address: vault,
      abi: coreAbi,
      functionName: 'setAsideFrozen',
      args: [1, requestId],
    });
    await expect(row).toHaveAttribute('data-status', 'frozen', { timeout: 45_000 });
    await expect(steps.locator('[data-here="true"]')).toHaveCount(0);
    await expect(row.getByTestId('usd-prime-request-cancel')).toHaveCount(0);
    await expect(cancelling).toHaveText(
      'Each request shows Cancel while it can still be cancelled.'
    );
  });
});

// The steps and Cancelling say what each request's own Cancel button says; a direct withdrawal, cancellable until it is
// settled, beside a screened one, first at the screener and then checked, follows a different rule, so the guide points
// to each request (`docs/decisions/2026-12-13-usd-prime-page-words-match-what-the-contracts-do.md`).
test('when a wallet’s withdrawals differ in route or in whether they can be cancelled, the steps point to each request’s Cancel', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await giveShares(whitelistedHolder, '800');
    await openConnected(page, vaultPath, whitelistedHolder);
    await request(page, 'usd-prime-withdrawal', '200');
    const directRow = page.locator(
      `[data-request-key="vault-withdrawal-${await newestVaultRedeemRequest(whitelistedHolder)}"]`
    );
    await expect(directRow).toHaveAttribute('data-status', 'queued');

    await setWhitelisted(whitelistedHolder, false);
    await expect(page.getByTestId('usd-prime-actions')).toHaveAttribute('data-route', 'screened', {
      timeout: 45_000,
    });
    await request(page, 'usd-prime-withdrawal', '300');
    const cancelling = page.getByTestId('withdrawal-cancel');
    const screeningRow = page.locator('[data-testid="usd-prime-request"][data-status="screening"]');
    await expect(screeningRow.getByTestId('usd-prime-request-cancel')).toBeVisible();
    await expect(directRow.getByTestId('usd-prime-request-cancel')).toBeVisible();
    await expect(cancelling).toHaveText(
      'Each request shows Cancel while it can still be cancelled.'
    );

    await asOperator({
      address: USD_PRIME.withdrawalScreener,
      abi: screenerAbi,
      functionName: 'approve',
      args: [await newestScreenerRequest(USD_PRIME.withdrawalScreener, whitelistedHolder)],
    });
    const checkedRow = page.locator(
      `[data-request-key="vault-withdrawal-${await newestVaultRedeemRequest(whitelistedHolder)}"]`
    );
    await expect(checkedRow).toHaveAttribute('data-status', 'queued', { timeout: 45_000 });

    await expect(directRow.getByTestId('usd-prime-request-cancel')).toBeVisible();
    await expect(checkedRow.getByTestId('usd-prime-request-cancel')).toHaveCount(0);
    const settlementStep = page.getByTestId('withdrawal-steps').locator('[data-step="settlement"]');
    await expect(settlementStep).toHaveAttribute('data-here', 'true');
    await expect(settlementStep.getByTestId('withdrawal-step-cancel')).toHaveCount(0);
    await expect(cancelling).toHaveText(
      'Each request shows Cancel while it can still be cancelled.'
    );
  });
});

// Max on an empty balance leaves nothing to quote or send, as an empty field does, instead of waiting on a fee quote
// that is never asked for (`docs/decisions/2026-12-13-usd-prime-page-words-match-what-the-contracts-do.md`).
test('Max on an empty balance leaves the form as an empty field does', async ({ page }) => {
  await onSnapshot(async () => {
    // No withdrawal minimum, so a zero amount meets no refusal of its own.
    await setRequestMinimums(usdc('100'), 0n);
    await openConnected(page, vaultPath, whitelistedHolder);
    const withdrawal = page.getByTestId('usd-prime-withdrawal');
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-minimum')).toHaveText(
      'Minimum 0.00 shares',
      { timeout: 45_000 }
    );
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-balance')).toHaveText('0.00');
    await withdrawal.getByRole('button', { name: 'Max', exact: true }).click();
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-amount')).toHaveValue('0.00');
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-blocker')).toHaveCount(0);
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-expected-fee')).toHaveText('-');
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-submit')).toBeDisabled();
  });
});

// The vault records a screened request when it is approved; when the screener's record of when the wallet asked is not
// among the newest ones read, the row says what the vault's time is rather than calling it the request's
// (`docs/decisions/2026-12-13-usd-prime-page-words-match-what-the-contracts-do.md`).
test('a screened request whose screener record is past the newest ones read says when it joined the vault’s queue', async ({
  page,
}) => {
  await onSnapshot(async () => {
    const amount = usdc('150');
    const requests = REQUESTS_SHOWN + 1n;
    await sendAs(screenedHolder, {
      address: USD_PRIME.usdc,
      abi: erc20Abi,
      functionName: 'approve',
      args: [USD_PRIME.depositScreener, amount * requests],
    });
    const requestAtScreener = () =>
      sendAs(screenedHolder, {
        address: USD_PRIME.depositScreener,
        abi: usdPrimeDepositScreenerAbi,
        functionName: 'requestDeposit',
        args: [amount, screenedHolder, screenedHolder, usdc('20')],
      });
    await requestAtScreener();
    await testClient.increaseTime({ seconds: 2 * 3_600 });
    await asOperator({
      address: USD_PRIME.depositScreener,
      abi: screenerAbi,
      functionName: 'approve',
      args: [await newestScreenerRequest(USD_PRIME.depositScreener, screenedHolder)],
    });
    const joinedAt = (await publicClient.getBlock()).timestamp;
    for (let made = 1n; made < requests; made++) await requestAtScreener();

    await openConnected(page, vaultPath, screenedHolder);
    const row = page.locator('[data-testid="usd-prime-request"][data-status="queued"]');
    await expect(row).toContainText('Deposit of');
    await expect(row.getByTestId('usd-prime-request-time')).toHaveText(momentText(joinedAt));
    await expect(row).toContainText(`Joined the vault’s queue ${momentText(joinedAt)}`);
    await expect(row).not.toContainText('Requested');
  });
});

// Sent back to the queue, a screened request's old id reads as cancelled, so it is no longer called checked, and its new
// id has no screener record, so it says when it rejoined the vault's queue
// (`docs/decisions/2026-12-13-usd-prime-page-words-match-what-the-contracts-do.md`).
test('a screened request sent back to the queue after a freeze is not called checked under its old id, and says when it rejoined', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await openConnected(page, vaultPath, screenedHolder);
    await request(page, 'usd-prime-deposit', '300');
    await asOperator({
      address: USD_PRIME.depositScreener,
      abi: screenerAbi,
      functionName: 'approve',
      args: [await newestScreenerRequest(USD_PRIME.depositScreener, screenedHolder)],
    });
    const oldId = await newestVaultDepositRequest(screenedHolder);
    const oldRow = page.locator(`[data-request-key="vault-deposit-${oldId}"]`);
    await expect(oldRow).toHaveAttribute('data-status', 'queued', { timeout: 45_000 });
    await expect(oldRow).toContainText(', checked');

    await asOperator({
      address: vault,
      abi: coreAbi,
      functionName: 'setFrozen',
      args: [screenedHolder, true],
    });
    await asOperator({
      address: vault,
      abi: coreAbi,
      functionName: 'setAsideFrozen',
      args: [0, oldId],
    });
    await asOperator({
      address: vault,
      abi: coreAbi,
      functionName: 'setFrozen',
      args: [screenedHolder, false],
    });
    await expect(oldRow).toHaveAttribute('data-status', 'frozen', { timeout: 45_000 });
    await testClient.increaseTime({ seconds: 3_600 });
    await oldRow.getByTestId('usd-prime-request-requeue').click();
    await expect(oldRow).toHaveAttribute('data-status', 'cancelled', { timeout: 60_000 });
    const rejoinedAt = (await publicClient.getBlock()).timestamp;
    await expect(oldRow).not.toContainText(', checked');

    const newRow = page.locator(
      `[data-request-key="vault-deposit-${await newestVaultDepositRequest(screenedHolder)}"]`
    );
    await expect(newRow).toHaveAttribute('data-status', 'queued');
    await expect(newRow).toContainText(`Joined the vault’s queue ${momentText(rejoinedAt)}`);
  });
});

test('a whitelisted request can be cancelled until it is settled, and comes back whole', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await openConnected(page, vaultPath, whitelistedHolder);
    const before = await balanceOf(USD_PRIME.usdc, whitelistedHolder);
    await request(page, 'usd-prime-deposit', '150');
    const row = requestRows(page).first();
    await expect(row).toHaveAttribute('data-status', 'queued');
    await row.getByTestId('usd-prime-request-cancel').click();
    await expect(row).toHaveAttribute('data-status', 'cancelled', { timeout: 60_000 });
    expect(await balanceOf(USD_PRIME.usdc, whitelistedHolder)).toBe(before);
  });
});

// Intent: the vault numbers deposit and withdrawal requests apart, so a wallet's deposit and withdrawal can share an id,
// and neither's Cancel may show the other's send as its own.
test('a deposit and a withdrawal with the same id each keep their own Cancel', async ({ page }) => {
  await onSnapshot(async () => {
    await giveShares(whitelistedHolder, '600');
    // Another listed wallet's requests bring the vault's two request counters level, so the holder's next deposit and
    // withdrawal requests take the same id.
    await sendAs(otherSaver, {
      address: USD_PRIME.usdc,
      abi: mintableAbi,
      functionName: 'mint',
      args: [otherSaver, usdc('3000')],
    });
    await giveShares(otherSaver, '1500');
    await setWhitelisted(otherSaver, true);
    await sendAs(otherSaver, {
      address: USD_PRIME.usdc,
      abi: erc20Abi,
      functionName: 'approve',
      args: [vault, usdc('1500')],
    });
    const nextIds = async () => {
      const [[, deposit], [, redeem]] = await Promise.all([
        publicClient.readContract({
          address: vault,
          abi: usdPrimeVaultAbi,
          functionName: 'depositQueue',
        }),
        publicClient.readContract({
          address: vault,
          abi: usdPrimeVaultAbi,
          functionName: 'redeemQueue',
        }),
      ]);
      return { deposit, redeem };
    };
    for (let next = await nextIds(); next.deposit !== next.redeem; next = await nextIds()) {
      await sendAs(
        otherSaver,
        next.deposit < next.redeem
          ? {
              address: vault,
              abi: coreAbi,
              functionName: 'requestDeposit',
              args: [usdc('100'), otherSaver, otherSaver, usdc('10')],
            }
          : {
              address: vault,
              abi: coreAbi,
              functionName: 'requestRedeem',
              args: [parseUnits('100', 18), otherSaver, otherSaver, usdc('10')],
            }
      );
    }
    await sendAs(whitelistedHolder, {
      address: USD_PRIME.usdc,
      abi: erc20Abi,
      functionName: 'approve',
      args: [vault, usdc('150')],
    });
    await sendAs(whitelistedHolder, {
      address: vault,
      abi: coreAbi,
      functionName: 'requestDeposit',
      args: [usdc('150'), whitelistedHolder, whitelistedHolder, usdc('10')],
    });
    await queueWithdrawalAtVault(whitelistedHolder, parseUnits('100', 18));
    const sharedId = await newestVaultDepositRequest(whitelistedHolder);
    expect(await newestVaultRedeemRequest(whitelistedHolder)).toBe(sharedId);

    await openConnected(page, vaultPath, whitelistedHolder);
    const depositRow = page.locator(`[data-request-key="vault-deposit-${sharedId}"]`);
    const withdrawalRow = page.locator(`[data-request-key="vault-withdrawal-${sharedId}"]`);
    const depositCancel = depositRow.getByTestId('usd-prime-request-cancel');
    const withdrawalCancel = withdrawalRow.getByTestId('usd-prime-request-cancel');
    await expect(depositCancel).toBeEnabled();
    await expect(withdrawalCancel).toBeEnabled();

    // Declined in the wallet, the deposit's Cancel says so; the withdrawal's says nothing and can still be pressed.
    await rejectNextTransaction(page);
    await depositCancel.click();
    await expect(depositRow.getByTestId('usd-prime-request-cancel-failure')).toHaveText(
      'You declined the request in your wallet, so nothing was sent.'
    );
    await expect(withdrawalRow.getByTestId('usd-prime-request-cancel-failure')).toHaveCount(0);
    await expect(withdrawalCancel).toHaveText('Cancel request');
    await expect(withdrawalCancel).toBeEnabled();

    // While the withdrawal's cancel waits for its block, only its own Cancel waits.
    await withMiningPaused(async () => {
      const cancelSent = page.waitForResponse(
        async (response) =>
          (response.request().postData() ?? '').includes('eth_getTransactionByHash') &&
          (await response.json()).result != null
      );
      await withdrawalCancel.click();
      await cancelSent;
      await expect(withdrawalCancel).toHaveText('waiting…');
      await expect(withdrawalCancel).toBeDisabled();
      await expect(depositCancel).toHaveText('Cancel request');
      await expect(depositCancel).toBeEnabled();
      await testClient.mine({ blocks: 1 });
    });
    await expect(withdrawalRow).toHaveAttribute('data-status', 'cancelled', { timeout: 60_000 });
    await expect(depositRow).toHaveAttribute('data-status', 'queued');
    await expect(depositCancel).toBeEnabled();
  });
});

test('a waiting request says what is ahead of it and how long it has waited', async ({ page }) => {
  await onSnapshot(async () => {
    // Another approved depositor's request is ahead in the vault's queue.
    const otherDepositor = '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f' as Address;
    await setWhitelisted(otherDepositor, true);
    await sendAs(otherDepositor, {
      address: USD_PRIME.usdc,
      abi: mintableAbi,
      functionName: 'mint',
      args: [otherDepositor, usdc('250')],
    });
    await sendAs(otherDepositor, {
      address: USD_PRIME.usdc,
      abi: erc20Abi,
      functionName: 'approve',
      args: [vault, usdc('250')],
    });
    await sendAs(otherDepositor, {
      address: vault,
      abi: coreAbi,
      functionName: 'requestDeposit',
      args: [usdc('250'), otherDepositor, otherDepositor, usdc('10')],
    });

    await openConnected(page, vaultPath, whitelistedHolder);
    await request(page, 'usd-prime-deposit', '120');
    const row = requestRows(page).first();
    await expect(row.getByTestId('usd-prime-request-ahead')).toHaveText(
      'Ahead of it: 250.00 USDC in the vault’s queue.'
    );
    await expect(row).toContainText('waiting under a minute so far');

    await testClient.increaseTime({ seconds: 2 * 60 * 60 + 30 });
    await testClient.mine({ blocks: 1 });
    await expect(row).toContainText('waiting 2 hours so far', { timeout: 45_000 });
    await expect(
      page.getByText('1 open. Requests are processed in the order they joined their queue.')
    ).toBeVisible();
  });
});

test('a waiting withdrawal says how many shares are ahead of it', async ({ page }) => {
  await onSnapshot(async () => {
    await giveShares(whitelistedHolder, '300');
    await giveShares(screenedHolder, '300');
    // Listed, so its request joins the vault's queue directly, ahead of the one made on the page.
    await setWhitelisted(screenedHolder, true);
    await sendAs(screenedHolder, {
      address: vault,
      abi: coreAbi,
      functionName: 'requestRedeem',
      args: [parseUnits('150', 18), screenedHolder, screenedHolder, usdc('10')],
    });

    await openConnected(page, vaultPath, whitelistedHolder);
    const withdrawal = page.getByTestId('usd-prime-withdrawal');
    await withdrawal.getByRole('button', { name: 'Max', exact: true }).click();
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-expected-fee')).not.toHaveText('-');
    await withdrawal.getByTestId('usd-prime-withdrawal-submit').click();
    const row = requestRows(page).filter({ hasText: 'Withdrawal of' });
    await expect(row.getByTestId('usd-prime-request-ahead')).toHaveText(
      'Ahead of it: 150.00 DFiPRIMEUSD in the vault’s queue.',
      { timeout: 60_000 }
    );
  });
});

test('a frozen wallet is told so, its waiting request is held aside, and once unfrozen it goes back to the queue', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await openConnected(page, vaultPath, whitelistedHolder);
    await request(page, 'usd-prime-deposit', '200');
    const row = requestRows(page).first();
    await expect(row).toHaveAttribute('data-status', 'queued');
    const requestId = await newestVaultDepositRequest(whitelistedHolder);

    await asOperator({
      address: vault,
      abi: coreAbi,
      functionName: 'setFrozen',
      args: [whitelistedHolder, true],
    });
    await expect(page.getByTestId('usd-prime-frozen')).toContainText(
      'This wallet is frozen at this vault',
      {
        timeout: 45_000,
      }
    );
    await page.getByTestId('usd-prime-deposit-amount').fill('500');
    await expect(page.getByTestId('usd-prime-deposit-blocker')).toContainText('frozen');
    await expect(page.getByTestId('usd-prime-deposit-submit')).toBeDisabled();
    await page.getByTestId('usd-prime-deposit-amount').fill('');
    await expect(row.getByTestId('usd-prime-request-cancel')).toHaveCount(0);

    // Anyone may set a frozen wallet's queued request aside, so it holds up no one.
    await asOperator({
      address: vault,
      abi: coreAbi,
      functionName: 'setAsideFrozen',
      args: [0, requestId],
    });
    await expect(row).toHaveAttribute('data-status', 'frozen', { timeout: 45_000 });
    await expect(row.getByTestId('usd-prime-request-status')).toHaveText(
      'Held aside: this wallet is frozen'
    );
    await expect(row.getByTestId('usd-prime-request-frozen')).toContainText(
      'Nothing can happen to it while this wallet is frozen'
    );
    await expect(row.getByTestId('usd-prime-request-requeue')).toHaveCount(0);

    await asOperator({
      address: vault,
      abi: coreAbi,
      functionName: 'setFrozen',
      args: [whitelistedHolder, false],
    });
    await expect(page.getByTestId('usd-prime-frozen')).toHaveCount(0, { timeout: 45_000 });
    await expect(row.getByTestId('usd-prime-request-frozen')).toContainText('no longer frozen');
    await row.getByTestId('usd-prime-request-requeue').click();
    // Requeued under a new id at the back of the queue; the old id reads as cancelled.
    await expect(
      page.locator('[data-testid="usd-prime-request"][data-status="queued"]')
    ).toHaveCount(1, {
      timeout: 60_000,
    });
    await expect(page.locator(`[data-request-key="vault-deposit-${requestId}"]`)).toHaveAttribute(
      'data-status',
      'cancelled'
    );
  });
});

test('deposits switched off are said in plain words and refuse a deposit request, while withdrawals stay open', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await giveShares(whitelistedHolder, '300');
    await openConnected(page, vaultPath, whitelistedHolder);
    await asOperator({
      address: vault,
      abi: coreAbi,
      functionName: 'setDepositsOpen',
      args: [false],
    });
    // One short line, with the reason behind its icon and no mention of launch
    // (`docs/decisions/2026-12-13-usd-prime-page-words-match-what-the-contracts-do.md`).
    await expect(page.getByTestId('usd-prime-deposits-closed')).toHaveText('Deposits are off', {
      timeout: 45_000,
    });
    await page.getByTestId('usd-prime-deposits-closed-info').hover();
    await expect(page.getByTestId('usd-prime-deposits-closed-info-text')).toHaveText(
      'DiversiFi keeps deposits off while it writes a loss into the share value, and switches them on when it is ready to take money.Withdrawal requests stay open, and requests already made stay in their queue.'
    );
    await page.getByTestId('usd-prime-deposit-amount').fill('500');
    await expect(page.getByTestId('usd-prime-deposit-blocker')).toContainText(
      'Deposits are switched off at this vault right now'
    );
    await expect(page.getByTestId('usd-prime-deposit-submit')).toBeDisabled();
    await page
      .getByTestId('usd-prime-withdrawal')
      .getByRole('button', { name: 'Max', exact: true })
      .click();
    await expect(page.getByTestId('usd-prime-withdrawal-submit')).toBeEnabled();
  });
});

test('a request declined in the wallet is said in plain words, and nothing is sent', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await giveShares(whitelistedHolder, '300');
    await openConnected(page, vaultPath, whitelistedHolder);
    const withdrawal = page.getByTestId('usd-prime-withdrawal');
    await withdrawal.getByRole('button', { name: 'Max', exact: true }).click();
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-expected-fee')).not.toHaveText('-');
    const shares = await balanceOf(vault, whitelistedHolder);
    await rejectNextTransaction(page);
    await withdrawal.getByTestId('usd-prime-withdrawal-submit').click();
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-failure')).toHaveText(
      'You declined the request in your wallet, so nothing was sent.'
    );
    expect(await balanceOf(vault, whitelistedHolder)).toBe(shares);
    // Only the setup's settled deposit is listed: no withdrawal request was made.
    await expect(requestRows(page).filter({ hasText: 'Withdrawal of' })).toHaveCount(0);
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-submit')).toBeEnabled();
  });
});

// Intent: the rate in the Vault info is the projected rate the lens calculates, and is called the projected rate.
test('the Vault info rate is the lens’s projected rate, and drops when a borrower’s call goes late', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    const onTime = await lensInvestments();
    await page.goto(vaultPath);
    const rate = page.getByTestId('vault-page-rate');
    await expect(rate).toHaveText(asYearlyRate(onTime.projectedNetAprWad));
    const figure = page.getByTestId('vault-info').locator('dl > div').filter({ has: rate });
    await expect(figure.locator('dt')).toContainText('Projected rate');
    // The value is the figure's only line: nothing about a measured rate or a history too short.
    await expect(figure.locator('dd')).toHaveCount(1);

    await page.getByTestId('vault-page-rate-info').hover();
    const tip = page.getByTestId('vault-page-rate-info-text');
    await expect(tip).toBeVisible();
    await expect(tip).toContainText('today’s investments and their rates');
    await expect(tip).toContainText('Late borrowers count at 0%');
    await expect(tip).toContainText(
      `Before the performance fee: ${asYearlyRate(onTime.projectedAprWad)}.`
    );

    await asOperator({
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'makeCall',
      args: [USD_PRIME.borrowerId, usdc('100')],
    });
    const terms = await publicClient.readContract({
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'borrowerTerms',
      args: [USD_PRIME.borrowerId],
    });
    await testClient.increaseTime({ seconds: Number(terms.noticePeriod) + 60 });
    await testClient.mine({ blocks: 1 });
    const late = await lensInvestments();
    expect(late.projectedNetAprWad).toBeLessThan(onTime.projectedNetAprWad);
    await expect(rate).toHaveText(asYearlyRate(late.projectedNetAprWad));
  });
});

// The partial-figures rule of `IUsdPrimeLens.Investments`: while Aave's balance or rate cannot be read, the total and
// the rates are shown as partial, never as the whole vault's.
for (const unreadable of ['balance', 'rate'] as const) {
  test(`while Aave’s ${unreadable} cannot be read, the total and the projected rates are marked partial`, async ({
    page,
  }) => {
    await onSnapshot(async () => {
      await investPool();
      await page.goto(vaultPath);
      const rate = page.getByTestId('vault-page-rate');
      const total = page.getByTestId('vault-page-tvl');
      await expect(rate).toContainText('% a year');
      await expect(rate).not.toContainText('partial');
      await expect(total).not.toContainText('partial');

      await testClient.setCode({
        address: USD_PRIME.venue,
        bytecode: unreadable === 'balance' ? VENUE_THAT_REVERTS : venueWithNoRate(usdc('400')),
      });
      await testClient.mine({ blocks: 1 });
      const partial = await lensInvestments();
      await expect(rate).toHaveText(`${asYearlyRate(partial.projectedNetAprWad)} partial`);
      await expect(total).toContainText('partial');
      await page.getByTestId('vault-page-rate-info').hover();
      const tip = page.getByTestId('vault-page-rate-info-text');
      await expect(tip).toBeVisible();
      await expect(tip).toContainText(
        `Before the performance fee: ${asYearlyRate(partial.projectedAprWad)} (partial).`
      );
    });
  });
}

/** `onContractRead` for one of the lens's reads. */
const onLensRead = (
  page: Page,
  functionName: 'vault' | 'investments' | 'sharePrice' | 'depositAssetsAhead' | 'redeemSharesAhead',
  handle: Parameters<typeof onContractRead>[3]
) =>
  onContractRead(
    page,
    USD_PRIME.lens,
    toFunctionSelector(getAbiItem({ abi: usdPrimeLensAbi, name: functionName }) as AbiFunction),
    handle
  );

/**
 * A share price no vault on the test chain converts to, so the page shows which contract it asked, with growth in the
 * sixth decimal, which four decimals cut off (`docs/decisions/2026-12-13-usd-prime-page-words-match-what-the-contracts-do.md`).
 */
const answerSharePrice = (page: Page) =>
  onLensRead(page, 'sharePrice', (route, requestId) =>
    route.fulfill({
      json: {
        jsonrpc: '2.0',
        id: requestId,
        result: encodeFunctionResult({
          abi: usdPrimeLensAbi,
          functionName: 'sharePrice',
          result: parseUnits('1.000196', 18),
        }),
      },
    })
  );

/** What one share converts to at the vault, as the page states a share's value. */
const convertedShareValue = async () =>
  formatSharePrice(
    await publicClient.readContract({
      address: vault,
      abi: coreAbi,
      functionName: 'convertToAssets',
      args: [parseUnits('1', 18)],
    }),
    6,
    'USDC',
    USD_PRIME_SHARE_PRICE_DECIMALS
  );

// The task's goal: the page reads `sharePrice` from the lens.
test('the share value is the lens’s share price, and the vault’s conversion while the lens does not give it', async ({
  page,
}) => {
  await answerSharePrice(page);
  await page.goto(vaultPath);
  const shareValue = page.getByTestId('vault-page-share-price');
  await expect(shareValue).toHaveText('1.000196 USDC');

  await onLensRead(page, 'sharePrice', (route) => route.abort());
  await page.reload();
  await expect(shareValue).toHaveText(await convertedShareValue());
});

// The lens only adds figures: while it cannot be read, the wallet keeps its balance, claims, cancels and withdrawals.
for (const unread of ['vault', 'queue positions'] as const) {
  test(`while the lens’s ${unread} cannot be read, the wallet can still claim, cancel and withdraw`, async ({
    page,
  }) => {
    for (const functionName of unread === 'vault'
      ? (['vault'] as const)
      : (['depositAssetsAhead', 'redeemSharesAhead'] as const)) {
      await onLensRead(page, functionName, (route) => route.abort());
    }
    await onSnapshot(async () => {
      await giveShares(whitelistedHolder, '300');
      const requestDeposit = async (amount: bigint) => {
        await sendAs(whitelistedHolder, {
          address: USD_PRIME.usdc,
          abi: erc20Abi,
          functionName: 'approve',
          args: [vault, amount],
        });
        await sendAs(whitelistedHolder, {
          address: vault,
          abi: coreAbi,
          functionName: 'requestDeposit',
          args: [amount, whitelistedHolder, whitelistedHolder, usdc('10')],
        });
      };
      // One deposit settled and waiting to be claimed, then one of each kind waiting in the queue.
      await requestDeposit(usdc('120'));
      await settleDeposits();
      await requestDeposit(usdc('150'));
      await sendAs(whitelistedHolder, {
        address: vault,
        abi: coreAbi,
        functionName: 'requestRedeem',
        args: [parseUnits('100', 18), whitelistedHolder, whitelistedHolder, usdc('10')],
      });

      await openConnected(page, vaultPath, whitelistedHolder);
      await expect(page.getByTestId('vault-page-position')).toContainText('USDC');
      await expect(page.getByTestId('usd-prime-claim-shares')).toBeEnabled();
      const waiting = requestRows(page).and(page.locator('[data-status="queued"]'));
      await expect(waiting).toHaveCount(2);
      await expect(waiting.getByTestId('usd-prime-request-ahead')).toHaveCount(0);
      const withdrawal = page.getByTestId('usd-prime-withdrawal');
      await withdrawal.getByRole('button', { name: 'Max', exact: true }).click();
      await expect(withdrawal.getByTestId('usd-prime-withdrawal-submit')).toBeEnabled();
      await waiting
        .filter({ hasText: 'Deposit of' })
        .getByTestId('usd-prime-request-cancel')
        .click();
      await expect(waiting).toHaveCount(1, { timeout: 60_000 });
    });
  });
}

// The lens's address is typed into the vault list, so a lens of another vault must never pass its rate, share price,
// fee quote or queue positions off as this one's. The page's RPC answers the lens's `vault()` with another address, as such a lens
// would.
test('a lens that belongs to another vault gives no rate, share price, deposit fee or queue position', async ({
  page,
}) => {
  await answerSharePrice(page);
  await onLensRead(page, 'vault', (route, requestId) =>
    route.fulfill({
      json: {
        jsonrpc: '2.0',
        id: requestId,
        result: encodeFunctionResult({
          abi: usdPrimeLensAbi,
          functionName: 'vault',
          result: USD_PRIME.depositScreener,
        }),
      },
    })
  );
  await onSnapshot(async () => {
    await giveShares(whitelistedHolder, '300');
    await sendAs(whitelistedHolder, {
      address: USD_PRIME.usdc,
      abi: erc20Abi,
      functionName: 'approve',
      args: [vault, usdc('150')],
    });
    await sendAs(whitelistedHolder, {
      address: vault,
      abi: coreAbi,
      functionName: 'requestDeposit',
      args: [usdc('150'), whitelistedHolder, whitelistedHolder, usdc('10')],
    });

    await openConnected(page, vaultPath, whitelistedHolder);
    await expect(page.getByTestId('vault-page-share-price')).toHaveText(
      await convertedShareValue()
    );
    await expect(page.getByTestId('vault-page-rate')).toHaveText('Could not read');
    // The rest of the page still works: the waiting request is listed and can be cancelled, and a withdrawal is quoted.
    const waiting = requestRows(page).and(page.locator('[data-status="queued"]'));
    await expect(waiting.getByTestId('usd-prime-request-cancel')).toBeEnabled();
    await expect(waiting.getByTestId('usd-prime-request-ahead')).toHaveCount(0);
    const withdrawal = page.getByTestId('usd-prime-withdrawal');
    await withdrawal.getByRole('button', { name: 'Max', exact: true }).click();
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-submit')).toBeEnabled();

    const deposit = page.getByTestId('usd-prime-deposit');
    await deposit.getByTestId('usd-prime-deposit-amount').fill('500');
    await expect(deposit.getByTestId('usd-prime-deposit-blocker')).toHaveText(
      'The vault did not quote the fees for this amount.'
    );
    await expect(deposit.getByTestId('usd-prime-deposit-expected-fee')).toHaveText('-');
    await expect(deposit.getByTestId('usd-prime-deposit-submit')).toBeDisabled();
  });
});

// The partial-figures rule again: while a rate is kept from the block before, its tags and warning are that block's,
// and the total's are this block's.
for (const change of ['fails', 'recovers'] as const) {
  test(`while the next rate is read after Aave ${change}, each partial warning stays with its own figure`, async ({
    page,
  }) => {
    await onSnapshot(async () => {
      await investPool();
      const venueCode = (await publicClient.getCode({ address: USD_PRIME.venue }))!;
      const setVenue = async (bytecode: Hex) => {
        await testClient.setCode({ address: USD_PRIME.venue, bytecode });
        await testClient.mine({ blocks: 1 });
      };
      if (change === 'recovers') await setVenue(VENUE_THAT_REVERTS);
      let isLensSlow = false;
      await onLensRead(page, 'investments', async (route) => {
        if (!isLensSlow) await route.fallback();
        // Otherwise the read is left unanswered, as a slow node leaves it.
      });
      await page.goto(vaultPath);
      const rate = page.getByTestId('vault-page-rate');
      const total = page.getByTestId('vault-page-tvl');
      await expect(rate).toContainText('% a year');
      await expect(rate).not.toContainText('updating');

      isLensSlow = true;
      await setVenue(change === 'fails' ? VENUE_THAT_REVERTS : venueCode);
      await expect(rate).toContainText('updating');
      await page.getByTestId('vault-page-rate-info').hover();
      const tip = page.getByTestId('vault-page-rate-info-text');
      await expect(tip).toBeVisible();
      if (change === 'fails') {
        await expect(total).toContainText('partial');
        await expect(rate).not.toContainText('partial');
        await expect(tip).not.toContainText(/partial/i);
      } else {
        await expect(total).not.toContainText('partial');
        await expect(rate).toContainText('partial');
        await expect(tip).toContainText('(partial).');
        await expect(tip).toContainText('Aave could not be read, so the rates may be off.');
      }
    });
  });
}

// A brief failure of either lens read the rate needs must not leave it unread on a chain that mines nothing more.
for (const failure of [
  'a connection lost while reading its investments',
  'an empty reply to its vault',
] as const) {
  test(`the projected rate recovers from ${failure} without a new block`, async ({ page }) => {
    let isLensDown = true;
    const isVaultRead = failure === 'an empty reply to its vault';
    await onLensRead(page, isVaultRead ? 'vault' : 'investments', (route, requestId) => {
      if (!isLensDown) return route.fallback();
      return isVaultRead
        ? route.fulfill({ json: { jsonrpc: '2.0', id: requestId, result: '0x' } })
        : route.abort();
    });
    await page.goto(vaultPath);
    const rate = page.getByTestId('vault-page-rate');
    await expect(rate).toHaveText('Could not read');
    const blockNumber = await publicClient.getBlockNumber();
    isLensDown = false;
    await expect(rate).toContainText('% a year');
    expect(await publicClient.getBlockNumber()).toBe(blockNumber);
  });
}

/** The lens's reading of the pool now. */
const lensPool = () =>
  publicClient.readContract({
    address: USD_PRIME.lens,
    abi: usdPrimeLensAbi,
    functionName: 'pool',
  });
/** What the vault can pay out now, as its lens reads it: its idle cash and what Aave would hand back. */
const cashNow = async () => (await lensPool()).liquidity.liquidNow;
const valueOfShares = (shares: bigint) =>
  publicClient.readContract({
    address: vault,
    abi: coreAbi,
    functionName: 'convertToAssets',
    args: [shares],
  });
const sharesWorth = (assets: bigint) =>
  publicClient.readContract({
    address: vault,
    abi: coreAbi,
    functionName: 'convertToShares',
    args: [assets],
  });
const redeemRecord = (id: bigint) =>
  publicClient.readContract({
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'redeemRequest',
    args: [id],
  });
/** The vault's request statuses this file names: `Queued` and `Settled` (`IUsdPrimeVault.RequestStatus`). */
const QUEUED = 1;
const SETTLED = 2;
/** Every withdrawal request id the holder has at the core vault, oldest first. */
const vaultRedeemRequests = async (holder: Address) => {
  const [, total] = await publicClient.readContract({
    address: vault,
    abi: coreAbi,
    functionName: 'redeemRequestsOf',
    args: [holder, 0n, 0n],
  });
  const [ids] = await publicClient.readContract({
    address: vault,
    abi: coreAbi,
    functionName: 'redeemRequestsOf',
    args: [holder, 0n, total],
  });
  return ids;
};
/** A whole number of USDC, rounded down, as the split button writes each part, worked out apart from the page's formatter. */
const wholeUsdc = (units: bigint) => (units / 10n ** 6n).toLocaleString('en-US');
/** A share amount as the form's field takes it back: two decimals rounded down, with no thousands commas. */
const fieldShares = (units: bigint) => shareFigure(units).replace(/,/g, '');

const vaultMinimumShares = () =>
  publicClient.readContract({
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'minRedeemShares',
  });
const screeningFeeShares = () =>
  publicClient.readContract({
    address: USD_PRIME.withdrawalScreener,
    abi: usdPrimeWithdrawalScreenerAbi,
    functionName: 'screeningFeeShares',
  });

/** The vault's fee on a withdrawal of `shares` today. */
const redeemFee = (shares: bigint) =>
  publicClient.readContract({
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'quoteRedeemFee',
    args: [shares],
  });
/** What a whitelisted withdrawal of `shares` is expected to pay out today: their value less the vault's fee on them. */
const expectedPayout = async (shares: bigint) =>
  (await valueOfShares(shares)) - (await redeemFee(shares));

/** The vault's withdrawal request, as the page sends it with its max fee. */
const requestRedeemAbi = parseAbi([
  'function requestRedeem(uint256 shares, address controller, address owner, uint256 maxFee) returns (uint256)',
]);

/** The page's next sent transaction the chain answers for, other than `otherThan`: its hash and call. Mining paused, it
 *  waits there for a block. */
const transactionWaiting = (page: Page, otherThan?: Hex) =>
  page
    .waitForResponse(async (response) => {
      if (!(response.request().postData() ?? '').includes('eth_getTransactionByHash')) return false;
      const sent = (await response.json()).result as { hash: Hex } | null;
      return sent != null && sent.hash !== otherThan;
    })
    .then(async (response) => (await response.json()).result as { hash: Hex; input: Hex });

/** The transactions `holder` sent in the blocks after `afterBlock`, oldest first: each one's target and call. */
const callsSentAfter = async (holder: Address, afterBlock: bigint) => {
  const latest = await publicClient.getBlockNumber();
  const calls: { to: Address | null; input: Hex }[] = [];
  for (let blockNumber = afterBlock + 1n; blockNumber <= latest; blockNumber++) {
    const block = await publicClient.getBlock({ blockNumber, includeTransactions: true });
    for (const transaction of block.transactions) {
      if (isAddressEqual(transaction.from, holder)) {
        calls.push({ to: transaction.to, input: transaction.input });
      }
    }
  }
  return calls;
};

/** Counts the page's reads of `convertToAssets(shares)` from the vault that the chain has answered. */
const countValueReads = (page: Page, shares: bigint) => {
  const data = encodeFunctionData({
    abi: coreAbi,
    functionName: 'convertToAssets',
    args: [shares],
  });
  const rpcOrigin = new URL(RPC_URL).origin;
  let answered = 0;
  page.on('requestfinished', (finished) => {
    if (new URL(finished.url()).origin !== rpcOrigin) return;
    const message = finished.postDataJSON() as {
      method?: string;
      params?: { to?: string; data?: string }[];
    } | null;
    const call = message?.method === 'eth_call' ? message.params?.[0] : undefined;
    if (call?.to?.toLowerCase() === vault.toLowerCase() && call.data === data) answered += 1;
  });
  return () => answered;
};

/**
 * Starts watching a request form's send buttons, and answers a reader of what the form's amount field held each time
 * one of them became pressable since then. Read from the page's own change records, in order, so a button left
 * pressable for a single render is seen too: its `disabled` removed, or a send button added without it, beside the
 * field's `value` attribute, which React keeps equal to what the field holds. Call it once the amount is typed: it waits
 * until the request can be sent, so the unlock that offers it the first time is not counted.
 */
const watchSendUnlocks = async (page: Page, formTestId: string) => {
  await expect(page.getByTestId(`${formTestId}-submit`)).toBeEnabled();
  await page.evaluate((testId) => {
    const form = document.querySelector(`[data-testid="${testId}"]`);
    const field = form?.querySelector(`[data-testid="${testId}-amount"]`);
    if (form == null || field == null) throw new Error(`No ${testId} form on the page`);
    const isSendButton = (node: Node): node is HTMLButtonElement =>
      node instanceof HTMLButtonElement &&
      [`${testId}-submit`, `${testId}-split`].includes(node.dataset.testid ?? '');
    type Change =
      | { kind: 'value'; oldValue: string | null }
      | { kind: 'disabled'; button: HTMLButtonElement; oldValue: string | null }
      | { kind: 'added'; button: HTMLButtonElement };
    const changes: Change[] = [];
    new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === 'attributes' && record.attributeName === 'value') {
          if (record.target === field) changes.push({ kind: 'value', oldValue: record.oldValue });
        } else if (record.type === 'attributes') {
          if (isSendButton(record.target)) {
            changes.push({ kind: 'disabled', button: record.target, oldValue: record.oldValue });
          }
        } else {
          for (const added of record.addedNodes) {
            const buttons =
              added instanceof Element ? [added, ...added.querySelectorAll('button')] : [];
            for (const button of buttons.filter(isSendButton))
              changes.push({ kind: 'added', button });
          }
        }
      }
    }).observe(form, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ['value', 'disabled'],
    });
    const wasUnlock = (change: Change, index: number) => {
      // A `disabled` that had a value before the change was removed.
      if (change.kind === 'disabled') return change.oldValue !== null;
      if (change.kind === 'value') return false;
      // An added button was pressable if the first change to it after it was added locked it, or none did and it is
      // pressable now.
      const next = changes
        .slice(index + 1)
        .find((later) => later.kind === 'disabled' && later.button === change.button);
      return next?.kind === 'disabled' ? next.oldValue === null : !change.button.disabled;
    };
    (window as unknown as { sendUnlocks: () => (string | null)[] }).sendUnlocks = () => {
      // Walked from the newest change back: the field held, at each change, what its next value change says it had
      // before, or what it holds now.
      let value = field.getAttribute('value');
      const unlockedWith: (string | null)[] = [];
      for (let index = changes.length - 1; index >= 0; index -= 1) {
        const change = changes[index];
        if (change.kind === 'value') value = change.oldValue;
        else if (wasUnlock(change, index)) unlockedWith.unshift(value);
      }
      return unlockedWith;
    };
  }, formTestId);
  return () =>
    page.evaluate(() =>
      (window as unknown as { sendUnlocks: () => (string | null)[] }).sendUnlocks()
    );
};

/** Sends a withdrawal request of `shares` from `holder` straight to the vault's queue, as a listed wallet does. */
const queueWithdrawalAtVault = async (holder: Address, shares: bigint) => {
  const listed = holder === whitelistedHolder;
  if (!listed) await setWhitelisted(holder, true);
  await sendAs(holder, {
    address: vault,
    abi: coreAbi,
    functionName: 'requestRedeem',
    args: [shares, holder, holder, usdc('10')],
  });
  if (!listed) await setWhitelisted(holder, false);
};

/** Sends a withdrawal request of `shares` from `holder` to the withdrawal screener, where it waits to be checked. */
const queueWithdrawalAtScreener = async (holder: Address, shares: bigint) => {
  await sendAs(holder, {
    address: vault,
    abi: erc20Abi,
    functionName: 'approve',
    args: [USD_PRIME.withdrawalScreener, shares],
  });
  await sendAs(holder, {
    address: USD_PRIME.withdrawalScreener,
    abi: usdPrimeWithdrawalScreenerAbi,
    functionName: 'requestRedeem',
    args: [shares, holder, holder, usdc('20')],
  });
};

/**
 * A pool with half its money lent out, a listed saver's withdrawal of 200 shares in the vault's queue and a screened
 * saver's withdrawal of 150 shares waiting to be checked. Answers the queued shares of each kind.
 */
const poolWithWithdrawalsWaiting = async () => {
  await investPool();
  await giveShares(screenedHolder, '700');
  const inVaultQueue = parseUnits('200', 18);
  const beingChecked = parseUnits('150', 18);
  await queueWithdrawalAtVault(whitelistedHolder, inVaultQueue);
  await queueWithdrawalAtScreener(screenedHolder, beingChecked);
  return { inVaultQueue, beingChecked };
};

/**
 * The invested pool, with the listed saver given 1,000 more shares and the vault lending them out, so today's cash stays
 * about 500 USDC while the saver holds well over 800 shares. After a split's first request the saver still holds more
 * than the whole amount typed, so the balance check alone does not stop it being sent again.
 */
const poolWithSaverHoldingMoreThanItsCash = async () => {
  await investPool();
  await giveShares(whitelistedHolder, '1000');
  await lendToSecondBorrower('1000');
};

// Intent: the withdrawal form says what is available now, less what is already queued ahead, and its info icon says it
// is today's figure, not a promise (the withdrawal-form decision record,
// docs/decisions/2026-12-13-usd-prime-withdrawal-form-says-what-can-be-paid-today.md).
test('a listed wallet’s withdrawal form says what is available now: today’s cash less the vault’s queue', async ({
  page,
}) => {
  await onSnapshot(async () => {
    const { inVaultQueue } = await poolWithWithdrawalsWaiting();
    await openConnected(page, vaultPath, whitelistedHolder);
    const available = page.getByTestId('usd-prime-withdrawal-available');
    // A listed wallet's request joins the vault's queue directly, behind what is already in it.
    await expect(available).toHaveText(
      inUsdc((await cashNow()) - (await valueOfShares(inVaultQueue)))
    );
    await expect(available).toHaveAttribute('data-over', 'false');
    await page.getByTestId('usd-prime-withdrawal-available-info').hover();
    const tip = page.getByTestId('usd-prime-withdrawal-available-info-text');
    await expect(tip).toContainText('It is today’s figure, not a promise');
    await expect(tip).toContainText(
      'Withdrawals are paid whole and in order, so a larger request waits until the vault has the cash for all of it.'
    );
  });
});

// Intent: the withdrawal-form decision record: a screened wallet's Available now also leaves out what waits to be
// checked, counted whole with its screening fees, so it is marked as a floor.
test('a screened wallet’s Available now also leaves out the withdrawals waiting to be checked ahead of it, as a floor', async ({
  page,
}) => {
  await onSnapshot(async () => {
    const { inVaultQueue, beingChecked } = await poolWithWithdrawalsWaiting();
    await openConnected(page, vaultPath, screenedHolder);
    await expect(page.getByTestId('usd-prime-withdrawal-available')).toHaveText(
      `At least ${inUsdc((await cashNow()) - (await valueOfShares(inVaultQueue + beingChecked)))}`
    );
    await page.getByTestId('usd-prime-withdrawal-available-info').hover();
    await expect(page.getByTestId('usd-prime-withdrawal-available-info-text')).toContainText(
      'Withdrawals waiting to be checked count whole, their screening fees too, so this may be a little low.'
    );
  });
});

// Intent: the lens's rule that an unread Aave reading counts as nothing and is said so (dfi-vaults
// docs/reference/usd-prime-lens.md, "liquidity").
test('while Aave’s cash cannot be read, Available now is the idle cash as a floor', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    // The venue still answers its balance, so the vault values it, but not the Aave pool behind it.
    await testClient.setCode({ address: USD_PRIME.venue, bytecode: venueWithNoRate(usdc('400')) });
    const { liquidity } = await lensPool();
    expect(liquidity.venuePayableKnown).toBe(false);
    await openConnected(page, vaultPath, whitelistedHolder);
    await expect(page.getByTestId('usd-prime-withdrawal-available')).toHaveText(
      `At least ${inUsdc(liquidity.idleAssets)}`
    );
    // Over a floor, the request may still fit, so the form does not say it waits.
    const withdrawal = page.getByTestId('usd-prime-withdrawal');
    await withdrawal.getByTestId('usd-prime-withdrawal-amount').fill('200');
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-over-available')).toHaveText(
      'May be more than is available now. Whole, it would then wait until the vault has the cash.'
    );
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-submit')).toBeEnabled();
    await page.getByTestId('usd-prime-withdrawal-available-info').hover();
    await expect(page.getByTestId('usd-prime-withdrawal-available-info-text')).toContainText(
      'This figure may be low, so a larger request may still be paid; if not, it waits until the vault has the cash for all of it.'
    );
  });
});

// Intent: the withdrawal-form decision record: one press splits a larger request into two, beside Request it whole, and withdrawals
// stay paid whole and in order.
test('a withdrawal larger than what is available now offers a split; the first part is paid and the second waits', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    await openConnected(page, vaultPath, whitelistedHolder);
    const withdrawal = page.getByTestId('usd-prime-withdrawal');
    const amount = withdrawal.getByTestId('usd-prime-withdrawal-amount');
    const available = withdrawal.getByTestId('usd-prime-withdrawal-available');
    const split = withdrawal.getByTestId('usd-prime-withdrawal-split');
    const submit = withdrawal.getByTestId('usd-prime-withdrawal-submit');
    // An amount today's cash covers is sent whole, with no split offered.
    await amount.fill('300');
    await expect(available).toHaveAttribute('data-over', 'false');
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-over-available')).toHaveCount(0);
    await expect(split).toHaveCount(0);
    await expect(submit).toHaveText('Request withdrawal');

    const typed = parseUnits('800', 18);
    await amount.fill('800');
    const cash = await cashNow();
    await expect(available).toHaveText(inUsdc(cash));
    await expect(available).toHaveAttribute('data-over', 'true');
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-over-available')).toHaveText(
      'More than is available now. Whole, it waits until the vault has the cash.'
    );
    await expect(split).toHaveText(/^Split: [\d,]+ now, [\d,]+ later$/);
    await expect(submit).toHaveText('Request it whole');
    const label = await split.textContent();
    await withdrawal.getByTestId('usd-prime-withdrawal-fee-info').hover();
    const splitFees = await withdrawal.getByTestId('usd-prime-withdrawal-split-fees').textContent();

    const sendUnlocks = await watchSendUnlocks(page, 'usd-prime-withdrawal');
    // Blocks are mined by hand while the split is sent, so the chain still holds the state the page priced the split
    // from when its first request arrives. The test chain cannot be relied on to read an earlier block: once an older,
    // identical copy of a block mined again after a snapshot ages out of anvil's kept states, that block is unreadable.
    const { first, atPress } = await withMiningPaused(async () => {
      const firstWaiting = transactionWaiting(page);
      await split.click();
      const firstRequest = await firstWaiting;
      const firstShares = decodeFunctionData({ abi: requestRedeemAbi, data: firstRequest.input })
        .args[0];
      const pricedAtPress = {
        firstValue: await valueOfShares(firstShares),
        firstPayout: await expectedPayout(firstShares),
        secondPayout: await expectedPayout(typed - firstShares),
        fees: (await redeemFee(firstShares)) + (await redeemFee(typed - firstShares)),
      };
      const secondWaiting = transactionWaiting(page, firstRequest.hash);
      await testClient.mine({ blocks: 1 });
      await secondWaiting;
      await testClient.mine({ blocks: 1 });
      return { first: firstShares, atPress: pricedAtPress };
    });
    const second = typed - first;
    await expect(amount).toHaveValue('', { timeout: 60_000 });
    // Sent, the amount is never offered again: no send button became pressable on the way to the empty field.
    expect(await sendUnlocks()).toEqual([]);
    const ids = await vaultRedeemRequests(whitelistedHolder);
    expect(ids).toHaveLength(2);
    const records = await Promise.all(ids.map(redeemRecord));
    // The first part and the rest of the typed shares, each at least the vault's minimum, and the first within today's
    // cash, close to all of it.
    expect(records.map((record) => record.amount)).toEqual([first, second]);
    const minimum = await vaultMinimumShares();
    expect(first).toBeGreaterThanOrEqual(minimum);
    expect(second).toBeGreaterThanOrEqual(minimum);
    expect(atPress.firstValue).toBeLessThanOrEqual(cash);
    expect(atPress.firstValue).toBeGreaterThan(cash - cash / 100n);
    // The button named what each request was expected to pay out when it was pressed.
    expect(label).toBe(
      `Split: ${wholeUsdc(atPress.firstPayout)} now, ${wholeUsdc(atPress.secondPayout)} later`
    );
    // The fee tip gave both requests' expected fees together, and the max fee each was then sent with and their sum.
    const [firstMaxFee, secondMaxFee] = records.map((record) => record.maxFee);
    expect(splitFees).toBe(
      `Split: the two requests are expected to pay ${inUsdc(atPress.fees)} in fees, and each keeps its own max fee, ${inUsdc(firstMaxFee)} and ${inUsdc(secondMaxFee)}, so at most ${inUsdc(firstMaxFee + secondMaxFee)} in all.`
    );

    await settleRedemptions();
    expect((await redeemRecord(ids[0])).status).toBe(SETTLED);
    expect((await redeemRecord(ids[1])).status).toBe(QUEUED);
    const waitingRow = requestRows(page).and(page.locator('[data-status="queued"]'));
    await expect(waitingRow).toHaveCount(1, { timeout: 45_000 });
    const shortfall = (await valueOfShares(second)) - (await cashNow());
    await expect(waitingRow.getByTestId('usd-prime-request-waits-for')).toHaveText(
      `Waits for DiversiFi to settle it and for ${inUsdc(shortfall)} more cash.`
    );
  });
});

// Intent: the withdrawal-form decision record: a screened wallet's split approves exactly the whole amount once, then sends both.
test('a screened withdrawal’s split approves the whole amount once and sends two checked requests, the first paid', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    await giveShares(screenedHolder, '700');
    // A listed saver's large withdrawal is ahead, so only part of today's cash is left for the next one.
    const queuedAhead = parseUnits('900', 18);
    await queueWithdrawalAtVault(whitelistedHolder, queuedAhead);
    await openConnected(page, vaultPath, screenedHolder);
    const withdrawal = page.getByTestId('usd-prime-withdrawal');
    const amount = withdrawal.getByTestId('usd-prime-withdrawal-amount');
    const split = withdrawal.getByTestId('usd-prime-withdrawal-split');
    // An amount today's cash covers is offered no split.
    await amount.fill('120');
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-available')).toHaveAttribute(
      'data-over',
      'false'
    );
    await expect(split).toHaveCount(0);

    const typed = parseUnits('650', 18);
    await amount.fill('650');
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-approval')).toHaveText(
      'Your wallet first approves exactly 650.00 shares for the screening contract, then sends the request, or both requests of the split.'
    );
    await expect(split).toBeEnabled();
    // A max fee typed to a tenth of a cent is each request's own cap, shown to its last unit with what they add up to.
    await withdrawal.getByTestId('usd-prime-withdrawal-fee-info').click();
    await withdrawal.getByTestId('usd-prime-withdrawal-max-fee-modify').click();
    await withdrawal.getByTestId('usd-prime-withdrawal-max-fee').fill('12.004');
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-split-fees')).toContainText(
      'each keeps its own max fee, 12.004 USDC and 12.004 USDC, so at most 24.008 USDC in all.'
    );
    // A press outside the pressed pop-up closes it and takes the focus out of its field.
    await withdrawal.getByTestId('usd-prime-withdrawal-balance').click();
    const beforeSplit = await publicClient.getBlockNumber();
    // Today's cash after the queue ahead, and the screening fee, in shares as the page priced the split: read now, not at
    // an earlier block, which this test chain can lose once a snapshot is restored.
    const availableSharesBefore = await sharesWorth(
      (await cashNow()) - (await valueOfShares(queuedAhead))
    );
    const feeShares = await screeningFeeShares();
    await split.click();
    await expect(amount).toHaveValue('', { timeout: 60_000 });
    // One approval, of exactly the typed shares to the screening contract, then the two requests to it.
    const sent = await callsSentAfter(screenedHolder, beforeSplit);
    expect(sent.map(({ to }) => (to == null ? null : getAddress(to)))).toEqual([
      getAddress(vault),
      getAddress(USD_PRIME.withdrawalScreener),
      getAddress(USD_PRIME.withdrawalScreener),
    ]);
    const approval = decodeFunctionData({ abi: erc20Abi, data: sent[0].input });
    expect(approval.functionName).toBe('approve');
    expect(approval.args).toEqual([getAddress(USD_PRIME.withdrawalScreener), typed]);
    expect(
      await publicClient.readContract({
        address: vault,
        abi: erc20Abi,
        functionName: 'allowance',
        args: [screenedHolder, USD_PRIME.withdrawalScreener],
      })
    ).toBe(0n);
    const [, total] = await publicClient.readContract({
      address: USD_PRIME.withdrawalScreener,
      abi: screenerAbi,
      functionName: 'requestsOf',
      args: [screenedHolder, 0n, 0n],
    });
    const [screenerIds] = await publicClient.readContract({
      address: USD_PRIME.withdrawalScreener,
      abi: screenerAbi,
      functionName: 'requestsOf',
      args: [screenedHolder, 0n, total],
    });
    expect(screenerIds).toHaveLength(2);
    const screening = (id: bigint) =>
      publicClient.readContract({
        address: USD_PRIME.withdrawalScreener,
        abi: usdPrimeWithdrawalScreenerAbi,
        functionName: 'screeningRequest',
        args: [id],
      });
    const [firstAsked, secondAsked] = await Promise.all(screenerIds.map(screening));
    expect(firstAsked.shares + secondAsked.shares).toBe(typed);
    expect([firstAsked.maxFee, secondAsked.maxFee]).toEqual([usdc('12.004'), usdc('12.004')]);
    const withdrawalRows = requestRows(page).filter({ hasText: /^Withdrawal of/ });
    await expect(withdrawalRows.getByTestId('usd-prime-request-max-fee')).toHaveText(
      ['12.004 USDC', '12.004 USDC'],
      { timeout: 45_000 }
    );
    // What the first puts in the vault's queue, after its screening fee, is within what was available.
    expect(firstAsked.shares - feeShares).toBeLessThanOrEqual(availableSharesBefore);

    for (const id of screenerIds) {
      await asOperator({
        address: USD_PRIME.withdrawalScreener,
        abi: screenerAbi,
        functionName: 'approve',
        args: [id],
      });
    }
    await settleRedemptions();
    const [firstChecked, secondChecked] = await Promise.all(screenerIds.map(screening));
    expect((await redeemRecord(firstChecked.coreRequestId)).status).toBe(SETTLED);
    expect((await redeemRecord(secondChecked.coreRequestId)).status).toBe(QUEUED);
  });
});

// Intent: the withdrawal-form decision record: Request it whole sends one request, which is paid whole and in order, so it waits.
test('Request it whole sends one request, which waits whole and says how much more cash it needs', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    await openConnected(page, vaultPath, whitelistedHolder);
    const typed = parseUnits('800', 18);
    const withdrawal = page.getByTestId('usd-prime-withdrawal');
    await withdrawal.getByTestId('usd-prime-withdrawal-amount').fill('800');
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-split')).toBeVisible();
    await withdrawal.getByTestId('usd-prime-withdrawal-submit').click();
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-amount')).toHaveValue('', {
      timeout: 60_000,
    });
    const ids = await vaultRedeemRequests(whitelistedHolder);
    expect(ids).toHaveLength(1);
    expect((await redeemRecord(ids[0])).amount).toBe(typed);

    await settleRedemptions();
    expect((await redeemRecord(ids[0])).status).toBe(QUEUED);
    const shortfall = (await valueOfShares(typed)) - (await cashNow());
    const row = requestRows(page).and(page.locator('[data-status="queued"]'));
    await expect(row.getByTestId('usd-prime-request-waits-for')).toHaveText(
      `Waits for DiversiFi to settle it and for ${inUsdc(shortfall)} more cash.`,
      { timeout: 45_000 }
    );
  });
});

// Intent: the withdrawal-form decision record: a saver whose split's second request did not go out is told so and can still send
// the rest.
test('when the wallet declines a split’s second request, the first stays sent and the rest is back in the field', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await poolWithSaverHoldingMoreThanItsCash();
    await openConnected(page, vaultPath, whitelistedHolder);
    const typed = parseUnits('800', 18);
    const withdrawal = page.getByTestId('usd-prime-withdrawal');
    await withdrawal.getByTestId('usd-prime-withdrawal-amount').fill('800');
    const split = withdrawal.getByTestId('usd-prime-withdrawal-split');
    await expect(split).toBeEnabled();
    // A listed wallet needs no approval, so the first request is the first transaction and the second is declined.
    await failTransactionAfter(page, 1, 'decline');
    const sendUnlocks = await watchSendUnlocks(page, 'usd-prime-withdrawal');
    await split.click();
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-split-outcome')).toHaveText(
      'The first request was sent. The second was not, so its shares are back in the field.',
      { timeout: 60_000 }
    );
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-failure')).toHaveText(
      'Second request: You declined the request in your wallet, so nothing was sent.'
    );
    const sentIds = await vaultRedeemRequests(whitelistedHolder);
    expect(sentIds).toHaveLength(1);
    const second = typed - (await redeemRecord(sentIds[0])).amount;
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-amount')).toHaveValue(
      fieldShares(second)
    );

    // The field holds the second part to the last unit, not only the two decimals it shows.
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-expected-fee')).not.toHaveText('-');
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-submit')).toBeEnabled();
    // From the press on, a send button became pressable only once the field held the second part, never the whole.
    const unlockedWith = await sendUnlocks();
    expect(unlockedWith.length).toBeGreaterThan(0);
    expect(new Set(unlockedWith)).toEqual(new Set([fieldShares(second)]));
    await withdrawal.getByTestId('usd-prime-withdrawal-submit').click();
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-amount')).toHaveValue('', {
      timeout: 60_000,
    });
    const [, secondId] = await vaultRedeemRequests(whitelistedHolder);
    expect((await redeemRecord(secondId)).amount).toBe(second);
  });
});

// Intent: a split's request whose wallet answer was lost may have been sent, so the form says so and never offers it
// again as unsent (docs/reference/vaults.md, "may have been sent").
test('when the wallet’s answer to a split’s second request is lost, the form says it may have been sent and offers nothing to resend', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await poolWithSaverHoldingMoreThanItsCash();
    await openConnected(page, vaultPath, whitelistedHolder);
    const typed = parseUnits('800', 18);
    const withdrawal = page.getByTestId('usd-prime-withdrawal');
    const amount = withdrawal.getByTestId('usd-prime-withdrawal-amount');
    await amount.fill('800');
    const split = withdrawal.getByTestId('usd-prime-withdrawal-split');
    await expect(split).toBeEnabled();
    await failTransactionAfter(page, 1, 'lose-answer');
    const sendUnlocks = await watchSendUnlocks(page, 'usd-prime-withdrawal');
    await split.click();
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-split-outcome')).toHaveText(
      'The first request was sent. Check your requests before you send the rest.',
      { timeout: 60_000 }
    );
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-failure')).toHaveText(
      'Second request: Your withdrawal request may have been sent, so check your wallet before you try again.'
    );
    await expect(amount).toHaveValue('');
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-submit')).toBeDisabled();
    await expect(split).toHaveCount(0);
    // Not even for one render was a send button pressable with the amount that may have been sent.
    expect(await sendUnlocks()).toEqual([]);
    // The wallet did send it: both requests wait in the vault's queue, the typed shares between them.
    const ids = await vaultRedeemRequests(whitelistedHolder);
    expect(ids).toHaveLength(2);
    const records = await Promise.all(ids.map(redeemRecord));
    expect(records[0].amount + records[1].amount).toBe(typed);
    await expect(requestRows(page).and(page.locator('[data-status="queued"]'))).toHaveCount(2, {
      timeout: 45_000,
    });
  });
});

// Intent: a request sent whole whose wallet answer was lost may have been sent too, so the form says so and empties the
// field (docs/reference/vaults.md, "may have been sent").
test('when the wallet’s answer to a whole request is lost, the form says it may have been sent and empties the field', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await giveShares(whitelistedHolder, '600');
    await openConnected(page, vaultPath, whitelistedHolder);
    const withdrawal = page.getByTestId('usd-prime-withdrawal');
    const amount = withdrawal.getByTestId('usd-prime-withdrawal-amount');
    await amount.fill('200');
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-expected-fee')).not.toHaveText('-');
    await failTransactionAfter(page, 0, 'lose-answer');
    const sendUnlocks = await watchSendUnlocks(page, 'usd-prime-withdrawal');
    await withdrawal.getByTestId('usd-prime-withdrawal-submit').click();
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-failure')).toHaveText(
      'Your withdrawal request may have been sent, so check your wallet before you try again.',
      { timeout: 60_000 }
    );
    await expect(amount).toHaveValue('');
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-submit')).toBeDisabled();
    expect(await sendUnlocks()).toEqual([]);
    const ids = await vaultRedeemRequests(whitelistedHolder);
    expect(ids).toHaveLength(1);
    expect((await redeemRecord(ids[0])).amount).toBe(parseUnits('200', 18));
  });
});

// Intent: a split whose first request may have been sent sends no second one, and the form says so
// (docs/reference/vaults.md, "may have been sent").
test('when the wallet’s answer to a split’s first request is lost, the form says it may have been sent and sends no second request', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    await openConnected(page, vaultPath, whitelistedHolder);
    const typed = parseUnits('800', 18);
    const withdrawal = page.getByTestId('usd-prime-withdrawal');
    const amount = withdrawal.getByTestId('usd-prime-withdrawal-amount');
    await amount.fill('800');
    const split = withdrawal.getByTestId('usd-prime-withdrawal-split');
    await expect(split).toBeEnabled();
    // A listed wallet needs no approval, so the first transaction is the first request.
    await failTransactionAfter(page, 0, 'lose-answer');
    const sendUnlocks = await watchSendUnlocks(page, 'usd-prime-withdrawal');
    await split.click();
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-split-outcome')).toHaveText(
      'The second request was not sent.',
      { timeout: 60_000 }
    );
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-failure')).toHaveText(
      'First request: Your withdrawal request may have been sent, so check your wallet before you try again.'
    );
    await expect(amount).toHaveValue('');
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-submit')).toBeDisabled();
    await expect(split).toHaveCount(0);
    expect(await sendUnlocks()).toEqual([]);
    // The wallet did send the first, and only the first.
    const ids = await vaultRedeemRequests(whitelistedHolder);
    expect(ids).toHaveLength(1);
    expect((await redeemRecord(ids[0])).amount).toBeLessThan(typed);
  });
});

// Intent: a send's lock and outcome outlive the page that started it, as the other vault pages' do
// (docs/reference/vaults.md, "transactionFlows.ts"), and a notice while the page is left says a request that may have
// been sent was not confirmed rather than that it failed.
test('leaving the page while a split is sent keeps it locked, and on return the form says what became of it', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    await openConnected(page, vaultPath, whitelistedHolder);
    const typed = parseUnits('800', 18);
    const menu = page.getByRole('navigation', { name: 'sections' });
    const withdrawal = page.getByTestId('usd-prime-withdrawal');
    const amount = withdrawal.getByTestId('usd-prime-withdrawal-amount');
    const split = withdrawal.getByTestId('usd-prime-withdrawal-split');
    const submit = withdrawal.getByTestId('usd-prime-withdrawal-submit');
    const toAccount = async () => {
      await page.getByTestId('account-block').click();
      await expect(page.getByTestId('account-page')).toBeVisible();
    };
    await amount.fill('800');
    await expect(split).toBeEnabled();
    await withdrawal.getByTestId('usd-prime-withdrawal-fee-info').click();
    await withdrawal.getByTestId('usd-prime-withdrawal-max-fee-modify').click();
    await withdrawal.getByTestId('usd-prime-withdrawal-max-fee').fill('2.005');
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-split-fees')).toContainText(
      'each keeps its own max fee, 2.005 USDC and 2.005 USDC, so at most 4.01 USDC in all.'
    );
    // A press outside the pressed pop-up closes it and takes the focus out of its field.
    await withdrawal.getByTestId('usd-prime-withdrawal-balance').click();
    // The first request is sent and answered; the wallet's answer to the second is lost.
    await failTransactionAfter(page, 1, 'lose-answer');
    await withMiningPaused(async () => {
      const firstWaiting = page.waitForResponse(
        async (response) =>
          (response.request().postData() ?? '').includes('eth_getTransactionByHash') &&
          (await response.json()).result != null
      );
      await split.click();
      await firstWaiting;
      await toAccount();
      await menu.getByRole('link', { name: 'USD Prime', exact: true }).click();
      // Back while the first request waits for its block: the split is still being sent, with what it was sent for.
      await expect(split).toHaveText('waiting…');
      await expect(split).toBeDisabled();
      await expect(submit).toBeDisabled();
      await expect(amount).toHaveValue('800');
      await expect(amount).toBeDisabled();
      await withdrawal.getByTestId('usd-prime-withdrawal-fee-info').hover();
      await expect(withdrawal.getByTestId('usd-prime-withdrawal-max-fee-value')).toHaveText(
        '2.005 USDC'
      );

      // Left again, the first request is mined and the second's answer is lost while no page shows the form.
      await toAccount();
      await testClient.mine({ blocks: 1 });
      await expect(page.getByText('Request withdrawal was not confirmed')).toBeVisible({
        timeout: 60_000,
      });
      await expect(
        page.getByText(
          'Your withdrawal request may have been sent, so check your wallet before you try again.'
        )
      ).toBeVisible();
      await testClient.mine({ blocks: 1 });
    });

    await menu.getByRole('link', { name: 'USD Prime', exact: true }).click();
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-split-outcome')).toHaveText(
      'The first request was sent. Check your requests before you send the rest.'
    );
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-failure')).toHaveText(
      'Second request: Your withdrawal request may have been sent, so check your wallet before you try again.'
    );
    await expect(amount).toHaveValue('');
    await expect(submit).toBeDisabled();
    const ids = await vaultRedeemRequests(whitelistedHolder);
    expect(ids).toHaveLength(2);
    const records = await Promise.all(ids.map(redeemRecord));
    expect(records[0].amount + records[1].amount).toBe(typed);
    expect(records.map((record) => record.maxFee)).toEqual([usdc('2.005'), usdc('2.005')]);
    const withdrawalRows = requestRows(page).filter({ hasText: /^Withdrawal of/ });
    await expect(withdrawalRows.getByTestId('usd-prime-request-max-fee')).toHaveText(
      ['2.005 USDC', '2.005 USDC'],
      { timeout: 45_000 }
    );
  });
});

// Intent: the withdrawal-form decision record: the split's first part leaves 0.5% of today's cash for the share price's
// growth even when that leaves no split to offer, and the request can still be sent whole.
test('when the split’s margin takes all that is available now, no split is offered and the request can still be sent whole', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    // A pool large enough that its 0.5% margin is far more than the vault's minimum and fees: what the queue ahead leaves
    // is under the margin, yet would make a split's first part on its own.
    await sendAs(otherSaver, {
      address: USD_PRIME.usdc,
      abi: mintableAbi,
      functionName: 'mint',
      args: [otherSaver, usdc('300000')],
    });
    await giveShares(otherSaver, '300000');
    const cash = await cashNow();
    // A queue ahead that leaves a quarter of a percent of today's cash, under the 0.5% margin.
    const queuedAhead = await sharesWorth(cash - cash / 400n);
    await queueWithdrawalAtVault(otherSaver, queuedAhead);
    const left = (await cashNow()) - (await valueOfShares(queuedAhead));
    expect(left).toBeGreaterThan(0n);
    expect(left).toBeLessThan(cash / 200n);
    // Without the margin, a split would be offered: the shares what is left buys make a first part, and the rest a
    // second, each at least the vault's minimum and worth more than the vault's fee on it.
    const typed = parseUnits('900', 18);
    const firstWithoutMargin = await sharesWorth(left);
    const minimum = await vaultMinimumShares();
    expect(firstWithoutMargin).toBeGreaterThanOrEqual(minimum);
    expect(typed - firstWithoutMargin).toBeGreaterThanOrEqual(minimum);
    const partsWithoutMargin = [firstWithoutMargin, typed - firstWithoutMargin];
    const receivedWithoutMargin: bigint[] = [];
    for (const part of partsWithoutMargin) {
      const fee = await redeemFee(part);
      const value = await valueOfShares(part);
      expect(fee).toBeLessThan(value);
      receivedWithoutMargin.push(value - fee);
    }

    await openConnected(page, vaultPath, whitelistedHolder);
    const withdrawal = page.getByTestId('usd-prime-withdrawal');
    const available = withdrawal.getByTestId('usd-prime-withdrawal-available');
    const amount = withdrawal.getByTestId('usd-prime-withdrawal-amount');
    await expect(available).toHaveText(inUsdc(left));
    // The split button also waits for each part's own fee quote, so a split still being quoted looks like none. Each
    // part the split would have without the margin is quoted through the form first: were the margin gone, typing 900
    // would then offer the split in the same render that lets the whole request be sent.
    for (const [index, part] of partsWithoutMargin.entries()) {
      await amount.fill(formatUnits(part, 18));
      await expect(withdrawal.getByTestId('usd-prime-withdrawal-expected-received')).toHaveText(
        inUsdc(receivedWithoutMargin[index])
      );
    }
    await amount.fill('900');
    await expect(available).toHaveAttribute('data-over', 'true');
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-over-available')).toHaveText(
      'More than is available now. Whole, it waits until the vault has the cash.'
    );
    const submit = withdrawal.getByTestId('usd-prime-withdrawal-submit');
    await expect(submit).toBeEnabled();
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-split')).toHaveCount(0);
    await expect(submit).toHaveText('Request withdrawal');
  });
});

// Intent: a split's parts, like a whole request, are held to the withdrawal screener's own fee rule, which weighs the
// vault's fee on all of a request's shares before the screening fee is taken (dfi-vaults
// UsdPrimeWithdrawalScreener.requestRedeem), so the form never offers a request the screener refuses.
test('a screened request the screener would refuse for its fees is offered neither whole nor as a split’s part', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    // Shares handed over rather than bought, so the pool's cash stays under what the screened saver holds, and a split's
    // first part keeps only a small margin under it.
    await sendAs(whitelistedHolder, {
      address: vault,
      abi: erc20Abi,
      functionName: 'transfer',
      args: [screenedHolder, parseUnits('700', 18)],
    });
    // A 5% withdrawal fee beside the flat 1 USDC and a 5 USDC screening fee. A request worth a little over 6 USDC
    // then clears the fees the vault takes on what reaches it, but not the fees the screener weighs on all of it. A
    // smaller screening fee would leave the two rules only cents apart.
    await asTimelock({
      address: USD_PRIME.withdrawalScreener,
      abi: usdPrimeWithdrawalScreenerAbi,
      functionName: 'setScreeningFee',
      args: [usdc('5')],
    });
    await setFees({
      withdrawalFeeWad: parseUnits('0.05', 18),
      performanceFeeWad: parseUnits('0.1', 18),
    });
    const minimumDeposit = await publicClient.readContract({
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'minDeposit',
    });
    await setRequestMinimums(minimumDeposit, await sharesWorth(usdc('1.2')));
    const minimum = (await vaultMinimumShares()) + (await screeningFeeShares());
    const requestAtScreener = (shares: bigint) =>
      publicClient.simulateContract({
        account: screenedHolder,
        address: USD_PRIME.withdrawalScreener,
        abi: usdPrimeWithdrawalScreenerAbi,
        functionName: 'requestRedeem',
        args: [shares, screenedHolder, screenedHolder, usdc('100')],
      });
    await expect(requestAtScreener(minimum)).rejects.toThrow('FeesExceedRequest');

    await openConnected(page, vaultPath, screenedHolder);
    const withdrawal = page.getByTestId('usd-prime-withdrawal');
    const amount = withdrawal.getByTestId('usd-prime-withdrawal-amount');
    const split = withdrawal.getByTestId('usd-prime-withdrawal-split');
    await amount.fill(formatUnits(minimum, 18));
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-blocker')).toHaveText(
      'This request is worth no more than its fees, so enter a larger amount.'
    );

    // Over what is available by less than the minimum, so a split's second part would be the minimum itself.
    const typed = await sharesWorth((await cashNow()) + usdc('6'));
    await amount.fill(formatUnits(typed, 18));
    const secondPartValueReads = countValueReads(page, minimum);
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-over-available')).toBeVisible();
    // Quoted twice, the poll's interval apart, so the first answer has been drawn before the split is looked for.
    await expect.poll(secondPartValueReads, { timeout: 30_000 }).toBeGreaterThanOrEqual(2);
    await expect(split).toHaveCount(0);
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-submit')).toBeEnabled();

    // A higher minimum makes the second part one the screener takes, and the split is offered and sent.
    await setRequestMinimums(minimumDeposit, await sharesWorth(usdc('1.6')));
    await expect(split).toBeEnabled({ timeout: 45_000 });
    await split.click();
    await expect(amount).toHaveValue('', { timeout: 60_000 });
    const [, total] = await publicClient.readContract({
      address: USD_PRIME.withdrawalScreener,
      abi: screenerAbi,
      functionName: 'requestsOf',
      args: [screenedHolder, 0n, 0n],
    });
    const [screenerIds] = await publicClient.readContract({
      address: USD_PRIME.withdrawalScreener,
      abi: screenerAbi,
      functionName: 'requestsOf',
      args: [screenedHolder, 0n, total],
    });
    expect(screenerIds).toHaveLength(2);
    const [firstAsked, secondAsked] = await Promise.all(
      screenerIds.map((id) =>
        publicClient.readContract({
          address: USD_PRIME.withdrawalScreener,
          abi: usdPrimeWithdrawalScreenerAbi,
          functionName: 'screeningRequest',
          args: [id],
        })
      )
    );
    expect(firstAsked.shares + secondAsked.shares).toBe(typed);
    expect(await valueOfShares(secondAsked.shares)).toBeLessThan(usdc('7'));
  });
});

// Intent: the withdrawal-form decision record: each waiting request shows its value in USDC and what it waits for.
test('a listed wallet’s waiting requests show their value and that they wait for DiversiFi to settle them', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await giveShares(whitelistedHolder, '600');
    await openConnected(page, vaultPath, whitelistedHolder);
    await request(page, 'usd-prime-withdrawal', '200');
    await request(page, 'usd-prime-deposit', '120');
    const withdrawalRow = requestRows(page)
      .filter({ hasText: 'Withdrawal of' })
      .and(page.locator('[data-status="queued"]'));
    await expect(withdrawalRow.getByTestId('usd-prime-request-value')).toHaveText(
      `Worth ${inUsdc(await valueOfShares(parseUnits('200', 18)))} today.`
    );
    await expect(withdrawalRow.getByTestId('usd-prime-request-waits-for')).toHaveText(
      'Waits for DiversiFi to settle it; today’s cash covers it.'
    );
    const depositRow = requestRows(page)
      .filter({ hasText: 'Deposit of' })
      .and(page.locator('[data-status="queued"]'));
    await expect(depositRow.getByTestId('usd-prime-request-waits-for')).toHaveText(
      'Waits for DiversiFi to settle it.'
    );
    // A deposit is already in USDC, which its title says.
    await expect(depositRow.getByTestId('usd-prime-request-value')).toHaveCount(0);
  });
});

// Intent: the withdrawal-form decision record: each waiting request shows its value in USDC and what it waits for.
test('a screened wallet’s requests wait to be checked, and its deposit for deposits to reopen while they are off', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await giveShares(screenedHolder, '600');
    await openConnected(page, vaultPath, screenedHolder);
    await request(page, 'usd-prime-withdrawal', '200');
    await request(page, 'usd-prime-deposit', '150');
    const withdrawalRow = requestRows(page).filter({ hasText: 'Withdrawal of' });
    await expect(withdrawalRow.getByTestId('usd-prime-request-value')).toHaveText(
      `Worth ${inUsdc(await valueOfShares(parseUnits('200', 18)))} today.`
    );
    await expect(withdrawalRow.getByTestId('usd-prime-request-waits-for')).toHaveText(
      'Waits for DiversiFi to check it, then to settle it; today’s cash covers it.'
    );
    const depositRow = requestRows(page)
      .filter({ hasText: 'Deposit of' })
      .and(page.locator('[data-status="screening"]'));
    await expect(depositRow.getByTestId('usd-prime-request-waits-for')).toHaveText(
      'Waits for DiversiFi to check it, then to settle it.'
    );

    // The check hands a deposit to the vault's own deposit request, which is refused while deposits are off.
    await asOperator({
      address: vault,
      abi: coreAbi,
      functionName: 'setDepositsOpen',
      args: [false],
    });
    await expect(depositRow.getByTestId('usd-prime-request-waits-for')).toHaveText(
      'Waits for deposits to reopen, then for DiversiFi to check it and settle it.',
      { timeout: 45_000 }
    );
  });
});

// Intent: the withdrawal-form decision record: Your deposits counts shares in a withdrawal request.
test('Your deposits counts shares waiting in a withdrawal request instead of reading 0.00', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await giveShares(whitelistedHolder, '800');
    await openConnected(page, vaultPath, whitelistedHolder);
    const position = page.getByTestId('vault-page-position');
    const detail = page.getByTestId('vault-page-position-detail');
    const held = await balanceOf(vault, whitelistedHolder);
    await expect(position).toHaveText(inUsdc(await valueOfShares(held)));
    await expect(detail).toHaveCount(0);

    const withdrawal = page.getByTestId('usd-prime-withdrawal');
    await withdrawal.getByRole('button', { name: 'Max', exact: true }).click();
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-expected-fee')).not.toHaveText('-');
    await withdrawal.getByTestId('usd-prime-withdrawal-submit').click();
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-amount')).toHaveValue('', {
      timeout: 60_000,
    });
    expect(await balanceOf(vault, whitelistedHolder)).toBe(0n);
    await expect(position).toHaveText(inUsdc(await valueOfShares(held)), { timeout: 45_000 });
    await expect(detail).toHaveText('In your withdrawal request');

    // Shares held beside the request are counted with it.
    await giveShares(whitelistedHolder, '100');
    const heldAgain = await balanceOf(vault, whitelistedHolder);
    const queuedValue = await valueOfShares(held);
    await expect(position).toHaveText(inUsdc((await valueOfShares(heldAgain)) + queuedValue), {
      timeout: 45_000,
    });
    await expect(detail).toHaveText(`Includes ${inUsdc(queuedValue)} in your requests`);
  });
});

// Intent: a waiting request's shortfall that counts withdrawals waiting to be checked whole, their screening fees too,
// is said as an upper bound (docs/reference/vaults.md, "may need up to").
test('a screened withdrawal behind another waiting to be checked says up to how much more cash it needs', async ({
  page,
}) => {
  await onSnapshot(async () => {
    const { inVaultQueue, beingChecked } = await poolWithWithdrawalsWaiting();
    // More waiting in the vault's queue, so today's cash covers the request ahead and not the saver's own.
    const moreInVaultQueue = parseUnits('700', 18);
    await queueWithdrawalAtVault(whitelistedHolder, moreInVaultQueue);
    await openConnected(page, vaultPath, screenedHolder);
    await request(page, 'usd-prime-withdrawal', '500');
    const ownShares = parseUnits('500', 18);
    const feeShares = await screeningFeeShares();
    const cash = await cashNow();
    const behind = page.locator(
      `[data-request-key="withdrawal-screener-withdrawal-${await newestScreenerRequest(USD_PRIME.withdrawalScreener, screenedHolder)}"]`
    );
    const needed = await valueOfShares(
      inVaultQueue + moreInVaultQueue + beingChecked + ownShares - feeShares
    );
    expect(needed).toBeGreaterThan(cash);
    await expect(behind.getByTestId('usd-prime-request-waits-for')).toHaveText(
      `Waits for DiversiFi to check it, then to settle it, and may need up to ${inUsdc(needed - cash)} more cash.`
    );
    // The request ahead of it has nothing ahead at screening, and today's cash covers it.
    const ahead = requestRows(page)
      .and(page.locator('[data-status="screening"]'))
      .filter({ hasText: 'Withdrawal of 150.00' });
    await expect(ahead.getByTestId('usd-prime-request-waits-for')).toHaveText(
      'Waits for DiversiFi to check it, then to settle it; today’s cash covers it.'
    );
  });
});

// Intent: Your deposits never reads a frozen wallet's settled requests as nothing, which the vault's claim reads do
// while it is frozen (docs/reference/vaults.md, "Your deposits").
test('while a wallet is frozen, Your deposits says it leaves out what is ready to claim', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await giveShares(whitelistedHolder, '800');
    await openConnected(page, vaultPath, whitelistedHolder);
    await request(page, 'usd-prime-withdrawal', '300');
    await settleRedemptions();
    const readyToClaim = await publicClient.readContract({
      address: vault,
      abi: coreAbi,
      functionName: 'maxWithdraw',
      args: [whitelistedHolder],
    });
    expect(readyToClaim).toBeGreaterThan(0n);
    const held = await balanceOf(vault, whitelistedHolder);
    const position = page.getByTestId('vault-page-position');
    await expect(position).toHaveText(inUsdc((await valueOfShares(held)) + readyToClaim), {
      timeout: 45_000,
    });

    await asOperator({
      address: vault,
      abi: coreAbi,
      functionName: 'setFrozen',
      args: [whitelistedHolder, true],
    });
    await expect(position).toHaveText(`At least ${inUsdc(await valueOfShares(held))}`, {
      timeout: 45_000,
    });
    await expect(page.getByTestId('vault-page-position-detail')).toHaveText(
      'Leaves out what is ready to claim while this wallet is frozen'
    );
  });
});
