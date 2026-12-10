import { expect, test } from './test';

/**
 * The app shell in the production bundle, built in the mainnet mode as `pnpm build` builds it for app.diversifi.tech
 * (playwright.config.ts). Mainnet has the DFiUSD pool and lists no vault yet, so the side menu lists Reserves and
 * Account, `/` is the Reserves section, and the Vaults section has no route. Requests to outside services are refused
 * in these tests, so the page draws without its mainnet figures.
 *
 * Plain version: on the real website, the menu shows the trading page and the account page, and no vaults page yet.
 */
test('on mainnet, where DFiUSD is and no vault is listed yet, the side menu lists Reserves and Account', async ({
  page,
}) => {
  const menu = page.getByRole('navigation', { name: 'sections' });
  const swapScreen = page.getByRole('region', { name: 'swap, mint and redeem' });
  await page.goto('/');
  await expect(swapScreen).toBeVisible();
  const listed = await page
    .getByTestId(/^section-link-/)
    .evaluateAll((links) =>
      links.map((link) => link.getAttribute('data-testid')!.replace('section-link-', ''))
    );
  expect(listed).toEqual(['reserves', 'account']);
  // `/` is the Reserves section, also at its own address.
  await expect(menu.getByTestId('section-link-reserves')).toHaveAttribute('aria-current', 'page');
  await menu.getByRole('link', { name: 'account', exact: true }).click();
  await expect(page.getByTestId('account-page')).toBeVisible();
  await menu.getByRole('link', { name: 'reserves', exact: true }).click();
  await expect(page).toHaveURL(/\/reserves$/);
  await expect(swapScreen).toBeVisible();
  await expect(menu.getByTestId('section-link-reserves')).toHaveAttribute('aria-current', 'page');

  await page.goto('/vaults');
  await expect(page.getByTestId('not-found')).toBeVisible();
});
