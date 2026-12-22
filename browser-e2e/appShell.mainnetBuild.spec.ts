import { expect, test } from './test';

/**
 * The app shell in the production bundle, built in the mainnet mode as `pnpm build` builds it for app.diversifi.tech
 * (playwright.config.ts). Mainnet has the DFiUSD pool and lists the USD Prime Vault, so the side menu lists DFiUSD and
 * USD Prime under the account block, `/` is the DFiUSD section, and USD Prime and `/vaults` open the vault's page.
 * Requests to outside services are refused in these tests, so the pages draw without their mainnet figures.
 *
 * Intent: USD Prime is released on Ethereum mainnet, its pages pointed at the mainnet deployment and loaded on
 * app.diversifi.tech, as asked when it was released there.
 *
 * Plain version: on the real website, the menu shows your account, the trading page and USD Prime, and USD Prime opens
 * the vault's page.
 */

/** The USD Prime Vault on Ethereum mainnet: the `core` of dfi-vaults' `deployments/usd-prime-1.json`. */
const MAINNET_USD_PRIME_VAULT = '0xDF1114D093e5998EA4141ff755f8eF237aC4A48c';

test('on mainnet the side menu lists DFiUSD and USD Prime under the account block, and USD Prime opens the mainnet vault', async ({
  page,
}) => {
  const menu = page.getByRole('navigation', { name: 'sections' });
  const swapScreen = page.getByRole('region', { name: 'swap, mint and redeem' });
  const vaultPage = page.getByTestId('vault-page');
  await page.goto('/');
  await expect(swapScreen).toBeVisible();
  const listed = await page
    .getByTestId(/^section-link-/)
    .evaluateAll((links) =>
      links.map((link) => link.getAttribute('data-testid')!.replace('section-link-', ''))
    );
  expect(listed).toEqual(['dfiusd', 'vaults']);
  await expect(page.getByTestId('app-menu').getByTestId('account-block')).toBeVisible();
  // `/` is the DFiUSD section, also at its own address.
  await expect(menu.getByTestId('section-link-dfiusd')).toHaveAttribute('aria-current', 'page');
  await menu.getByRole('link', { name: 'DFiUSD', exact: true }).click();
  await expect(page).toHaveURL(/\/dfiusd$/);
  await expect(swapScreen).toBeVisible();
  await expect(menu.getByTestId('section-link-dfiusd')).toHaveAttribute('aria-current', 'page');

  await menu.getByRole('link', { name: 'USD Prime', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/vaults/${MAINNET_USD_PRIME_VAULT}$`));
  await expect(vaultPage.getByTestId('vault-page-address')).toHaveText(MAINNET_USD_PRIME_VAULT);
  await expect(menu.getByTestId('section-link-vaults')).toHaveAttribute('aria-current', 'page');

  // No page lists every vault: `/vaults` replaces itself with the same vault's page.
  await page.goto('/vaults');
  await expect(page).toHaveURL(new RegExp(`/vaults/${MAINNET_USD_PRIME_VAULT}$`));
  await expect(vaultPage.getByTestId('vault-page-address')).toHaveText(MAINNET_USD_PRIME_VAULT);
});
