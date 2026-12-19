import { expect, test } from './test';

/**
 * The app shell in the production bundle, built in the mainnet mode as `pnpm build` builds it for app.diversifi.tech
 * (playwright.config.ts). Mainnet has the DFiUSD pool and lists no vault yet, so the side menu lists DFiUSD under the
 * account block, `/` is the DFiUSD section, and the Vaults section has no route. Requests to outside services are
 * refused in these tests, so the page draws without its mainnet figures.
 *
 * Plain version: on the real website, the menu shows your account and the trading page, and no vaults page yet.
 */
test('on mainnet, where DFiUSD is and no vault is listed yet, the side menu lists DFiUSD under the account block', async ({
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
  expect(listed).toEqual(['dfiusd']);
  await expect(page.getByTestId('app-menu').getByTestId('account-block')).toBeVisible();
  // `/` is the DFiUSD section, also at its own address.
  await expect(menu.getByTestId('section-link-dfiusd')).toHaveAttribute('aria-current', 'page');
  await menu.getByRole('link', { name: 'DFiUSD', exact: true }).click();
  await expect(page).toHaveURL(/\/dfiusd$/);
  await expect(swapScreen).toBeVisible();
  await expect(menu.getByTestId('section-link-dfiusd')).toHaveAttribute('aria-current', 'page');

  await page.goto('/vaults');
  await expect(page.getByTestId('not-found')).toBeVisible();
});
