import type { Page } from '@playwright/test';
import { encodeAbiParameters, encodeFunctionData, parseAbi } from 'viem';

import { MainnetRecording } from './mainnetRecording';
import { publishedTerms, termsWindow } from './termsWindow';
import { expect, test } from './test';
import { openConnected, watchWallet } from './wallet';

/**
 * Redeeming DFiUSD v1 in the production bundle on Ethereum, answered from a recording (`./mainnetRecording`), by an
 * account whose acceptance of the terms nobody can confirm: every request to another computer is refused (`./test`),
 * the terms service's included.
 *
 * Intent, in Stephen's words: "they're not allowed to make a transaction within our app if they have not signed"
 * (docs/decisions/2026-12-26-accounts-sign-the-terms-before-they-transact.md), which holds while the service cannot
 * be asked, and that a high-risk wallet is refused before anything about the terms.
 *
 * Plain version: on the real website, when nobody can check whether you agreed to the terms, nothing is sent and the
 * page says so.
 */
const TERMS_SERVICE = 'https://terms-api.diversifi.tech';
/** A public Ethereum wallet that holds DFiUSD, so the page offers it the redemption. */
const DFIUSD_HOLDER = '0x1c59D18a929ec9Aa0A7e0B511F5aAF375A6754bA';
/** Chainalysis's list of high-risk wallets on Ethereum. */
const SCREENING_ORACLE = '0x40C57923924B5c5c5455c48D93317139ADDaC8fb';
const IS_FLAGGED = encodeFunctionData({
  abi: parseAbi(['function isSanctioned(address account) view returns (bool)']),
  args: [DFIUSD_HOLDER],
});
const YES = encodeAbiParameters([{ type: 'bool' }], [true]);

/** Opens the redemption of 5 DFiUSD up to its last button, which sends. */
const reviewRedemption = async (page: Page) => {
  await openConnected(page, '/dfiusd', DFIUSD_HOLDER);
  const screen = page.getByRole('region', { name: 'swap, mint and redeem' });
  await screen.getByRole('tab', { name: 'mint & redeem' }).click();
  await screen.getByRole('textbox', { name: 'you give' }).fill('5');
  await screen.getByRole('button', { name: /^review / }).click();
  return page.getByRole('button', { name: 'confirm', exact: true });
};

test('with the terms service out of reach a redemption is not sent, and the page says why', async ({
  page,
}) => {
  const recording = await MainnetRecording.open('dfiusdRedemption');
  await recording.serve(page);
  const { fingerprint } = await publishedTerms(page);
  const wallet = await watchWallet(page);
  const confirm = await reviewRedemption(page);

  const askedTheService = page.waitForRequest(
    `${TERMS_SERVICE}/v1/acceptances/${fingerprint}/${DFIUSD_HOLDER}`
  );
  await confirm.click();
  await askedTheService;

  const { window, signMessage } = termsWindow(page);
  await expect(window.getByRole('heading')).toHaveText('Can’t confirm the terms right now');
  await expect(window).toContainText('Your transaction was not sent.');
  await expect(signMessage).toHaveCount(0);
  expect(wallet.asked('eth_sendTransaction')).toEqual([]);
});

test('a wallet found to be high risk is disconnected, and is asked neither to sign nor to send', async ({
  page,
}) => {
  const recording = await MainnetRecording.open('dfiusdRedemption');
  let isFlagged = false;
  await recording.serve(page, {
    change: ({ target, callData }, answer) =>
      isFlagged &&
      target.toLowerCase() === SCREENING_ORACLE.toLowerCase() &&
      callData === IS_FLAGGED
        ? YES
        : answer,
  });
  const wallet = await watchWallet(page);
  const confirm = await reviewRedemption(page);
  await confirm.click();
  const { window } = termsWindow(page);
  await expect(window).toBeVisible();

  isFlagged = true;
  // The person comes back to the tab, which has the page read again.
  await page.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
  );

  await expect(page.getByText('Your address is restricted')).toBeVisible();
  await expect(window).toHaveCount(0);
  await expect(confirm).toBeDisabled();
  expect(wallet.asked('personal_sign')).toEqual([]);
  expect(wallet.asked('eth_sendTransaction')).toEqual([]);
});
