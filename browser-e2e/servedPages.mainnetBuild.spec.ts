import { expect, test } from '@playwright/test';

/**
 * Every page the app serves, as the mainnet production bundle serves it (playwright.config.ts), opened by its address in
 * a browser. Each one must show its own heading and must not throw an uncaught error while it loads.
 *
 * Intent: every page the site serves opens whole. A module missing from the bundle that a served page needs fails here
 * as a blank page, a missing heading or an uncaught error.
 *
 * Plain version: the test opens each page of the app and checks that it shows its title and does not crash.
 */
const SERVED_PAGES: { address: string; heading: string | RegExp }[] = [
  { address: '/', heading: 'swap, mint and redeem DFiUSD' },
  { address: '/dfiusd', heading: 'swap, mint and redeem DFiUSD' },
  // The USD Prime Vault's page, whose title is the vault's name once the chain answers, and "vault" until then.
  { address: '/vaults/0xDF1114D093e5998EA4141ff755f8eF237aC4A48c', heading: /^vault$/ },
  { address: '/vaults', heading: /^vault$/ },
  { address: '/account', heading: 'My Account.' },
  { address: '/terms', heading: /^Terms$/ },
  { address: '/terms/GeneralTerms', heading: 'General Terms and Conditions' },
  { address: '/terms/USDPrimeTerms', heading: 'USD Prime Vault Terms and Conditions' },
  { address: '/terms/PrivacyNotice', heading: 'Privacy Notice' },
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

test('the tab icon is the logo the app shows, as asked when the favicon was changed', async ({
  page,
}) => {
  await page.route(/^https?:\/\//, (route) =>
    THIS_COMPUTER.test(route.request().url()) ? route.continue() : route.abort()
  );
  await page.goto('/');
  const logoDot = page.getByRole('link', { name: 'DiversiFi home' }).locator('svg > circle');
  await expect(logoDot).toBeVisible();
  const logoColors = await logoDot.evaluate((dot) => ({
    dot: getComputedStyle(dot).fill,
    ring: getComputedStyle(dot.parentElement!.querySelector('g')!).stroke,
  }));

  const iconColors = await page.evaluate(async () => {
    const icon = new Image();
    icon.src = document.querySelector<HTMLLinkElement>('link[rel="icon"]')!.href;
    await icon.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 100;
    const context = canvas.getContext('2d')!;
    context.drawImage(icon, 0, 0, 100, 100);
    const colorAt = (x: number, y: number) =>
      `rgb(${context.getImageData(x, y, 1, 1).data.slice(0, 3).join(', ')})`;
    // The mark's centre dot, and a point on its longest arc, up and to the right of the dot.
    return { dot: colorAt(50, 50), ring: colorAt(75, 25) };
  });

  expect(iconColors).toEqual(logoColors);
});
