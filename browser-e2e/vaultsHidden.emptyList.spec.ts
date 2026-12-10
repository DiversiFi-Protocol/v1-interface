import { USD_PRIME } from './chain';
import { expect, test } from './test';

/**
 * The app built for a network whose vault list is empty, as mainnet's is until USD Prime launches there
 * (playwright.config.ts serves it with `VITE_LOCAL_VAULTS` empty). The Vaults section must not exist at all: no nav
 * entry in any layout and no route, so merging the section can never show an empty page.
 *
 * Plain version: when there are no vaults to show, the app has no Vaults link and no Vaults page.
 */
test('with an empty vault list there is no Vaults link in any nav and no Vaults page', async ({
  page,
}) => {
  await page.goto('/');
  const appNav = page.getByRole('navigation', { name: 'app' });
  await expect(appNav.getByRole('link', { name: 'app' })).toBeVisible();
  await expect(appNav.getByRole('link', { name: 'vaults' })).toHaveCount(0);

  for (const path of ['/vaults', `/vaults/${USD_PRIME.vault}`]) {
    await page.goto(path);
    await expect(page.getByText('Page not found')).toBeVisible();
    await expect(page.getByTestId('vault-list')).toHaveCount(0);
    await expect(page.getByTestId('vault-page')).toHaveCount(0);
  }

  // The sidebar on a wide screen and the top bar on a phone.
  await page.goto('/account');
  await expect(page.getByRole('link', { name: 'All vaults' })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/account');
  await expect(page.getByRole('link', { name: 'Vaults', exact: true })).toHaveCount(0);
});
