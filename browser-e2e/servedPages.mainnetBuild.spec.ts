import { expect, test } from '@playwright/test';

/**
 * Every page the app serves, as the mainnet production bundle serves it (playwright.config.ts), opened by its address in
 * a browser. Each one must show its own heading and must not throw an uncaught error while it loads.
 *
 * Intent: removing code nothing uses (the retired Pool swap, mint and redeem screens, and the modules only they
 * loaded) changes none of these pages. A deleted module that a served page still needs fails here as a blank page,
 * a missing heading or an uncaught error.
 *
 * Plain version: the test opens each page of the app and checks that it shows its title and does not crash.
 */
const SERVED_PAGES: { address: string; heading: string }[] = [
  { address: '/', heading: 'swap, mint and redeem DFiUSD' },
  { address: '/reserves', heading: 'swap, mint and redeem DFiUSD' },
  { address: '/account', heading: 'account.' },
  { address: '/terms/GeneralTerms', heading: 'Terms and Conditions' },
  { address: '/terms/DFiUSDTerms', heading: 'DFIUSD Terms and Conditions' },
  { address: '/terms/DFiUSDMintUserTerms', heading: 'DFIUSD Mint User Agreement' },
  { address: '/blocked', heading: 'Blocked' },
  { address: '/no-such-page', heading: 'Page not found' },
];

/**
 * Requests to any host other than this computer are refused, so the pages load only what the build ships. That keeps
 * the test the same whether or not the machine is online.
 */
const THIS_COMPUTER = /^https?:\/\/(127\.0\.0\.1|localhost)[:/]/;

for (const { address, heading } of SERVED_PAGES) {
  test(`${address} shows its heading and throws no uncaught error`, async ({ page }) => {
    const uncaughtErrorMessages: string[] = [];
    page.on('pageerror', (error) => uncaughtErrorMessages.push(error.message));
    await page.route(/^https?:\/\//, (route) =>
      THIS_COMPUTER.test(route.request().url()) ? route.continue() : route.abort()
    );

    await page.goto(address);

    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    expect(uncaughtErrorMessages).toEqual([]);
  });
}
