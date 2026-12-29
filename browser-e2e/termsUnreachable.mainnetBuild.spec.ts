import type { Page } from '@playwright/test';

import { MainnetRecording } from './mainnetRecording';
import { serveWithScreening } from './screening';
import { MAINNET_BUILD_DIR, MAINNET_WORKER_PORT } from './servers';
import { publishedTerms, termsWindow } from './termsWindow';
import { expect, test } from './test';
import { placeVisitor, type VisitorPlace } from './visitor';
import { openConnected, watchWallet } from './wallet';
import { startWorker } from './workerServer';

/**
 * Redeeming DFiUSD v1 in the production bundle on Ethereum, answered from a recording (`./mainnetRecording`), by an
 * account whose acceptance of the terms nobody can confirm: every request to another computer is refused (`./test`),
 * the terms service's included. The site's own Worker serves the bundle, because without its word on where the visitor
 * is nobody may transact and the terms are never asked about.
 *
 * Intent, in Stephen's words: "they're not allowed to make a transaction within our app if they have not signed"
 * (docs/decisions/2026-12-26-accounts-sign-the-terms-before-they-transact.md), which holds while the service cannot
 * be asked, and that neither a high-risk wallet nor a visitor who may not transact is asked about the terms.
 *
 * Plain version: on the real website, when nobody can check whether you agreed to the terms, nothing is sent and the
 * page says so.
 */
const TERMS_SERVICE = 'https://terms-api.diversifi.tech';
const GERMANY: VisitorPlace = { country: 'DE' };
const UNITED_STATES: VisitorPlace = { country: 'US' };
/** A public Ethereum wallet that holds DFiUSD, so the page offers it the redemption. */
const DFIUSD_HOLDER = '0x1c59D18a929ec9Aa0A7e0B511F5aAF375A6754bA';

const SITE = `http://127.0.0.1:${MAINNET_WORKER_PORT}`;
test.use({ baseURL: SITE });

let worker: Awaited<ReturnType<typeof startWorker>>;
test.beforeAll(async () => {
  worker = await startWorker({
    site: 'mainnet',
    buildDir: MAINNET_BUILD_DIR,
    port: MAINNET_WORKER_PORT,
  });
});
test.afterAll(() => worker?.stop());

const dfiusdScreen = (page: Page) => page.getByRole('region', { name: 'swap, mint and redeem' });

/** Opens the redemption of 5 DFiUSD up to its last button, which sends. */
const reviewRedemption = async (page: Page) => {
  await openConnected(page, '/dfiusd', DFIUSD_HOLDER);
  const screen = dfiusdScreen(page);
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
  await placeVisitor(page, SITE, GERMANY);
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

test('a visitor who has moved to where nobody may transact is told so, and is not asked about the terms', async ({
  page,
}) => {
  await (await MainnetRecording.open('dfiusdRedemption')).serve(page);
  const visitor = await placeVisitor(page, SITE, GERMANY);
  const wallet = await watchWallet(page);
  const confirm = await reviewRedemption(page);

  visitor.moveTo(UNITED_STATES);
  await confirm.click();
  await expect(page.getByTestId('jurisdiction-banner')).toBeVisible();
  await expect(page.getByTestId('dfiusd-submit')).toHaveText('unavailable in your jurisdiction');
  await expect(termsWindow(page).window).toHaveCount(0);
  expect(wallet.asked('personal_sign')).toEqual([]);
  expect(wallet.asked('eth_sendTransaction')).toEqual([]);
});

test('a wallet found to be high risk is disconnected, and the window about the terms closes', async ({
  page,
}) => {
  const screening = await serveWithScreening(
    page,
    await MainnetRecording.open('dfiusdRedemption'),
    DFIUSD_HOLDER
  );
  await placeVisitor(page, SITE, GERMANY);
  const confirm = await reviewRedemption(page);
  await confirm.click();
  const { window } = termsWindow(page);
  await expect(window).toBeVisible();

  await screening.flag();
  await expect(window).toHaveCount(0);
  await expect(dfiusdScreen(page).getByRole('button', { name: 'connect wallet' })).toBeVisible();
});
