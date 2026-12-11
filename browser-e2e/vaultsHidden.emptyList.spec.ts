import type { Page } from '@playwright/test';

import { USD_PRIME } from './chain';
import { expect, test } from './test';

/**
 * The app built for a network whose vault list is empty, as mainnet's is until USD Prime launches there
 * (playwright.config.ts serves it with `VITE_LOCAL_VAULTS` empty), on the local chain, which has no DFiUSD pool either.
 * The Vaults section must not exist at all: no entry in the side menu, on a wide screen or a phone, and no route, so
 * merging the section can never show an empty page. Reserves has nothing to show here either, so Account is the only
 * section.
 *
 * Plain version: when there are no vaults to show, the app has no Vaults link and no Vaults page.
 */
const listedSections = (page: Page) =>
  page
    .getByTestId(/^section-link-/)
    .evaluateAll((links) =>
      links.map((link) => link.getAttribute('data-testid')!.replace('section-link-', ''))
    );

test('with an empty vault list there is no Vaults entry in the side menu and no Vaults page', async ({
  page,
}) => {
  await page.goto('/');
  const menu = page.getByRole('navigation', { name: 'sections' });
  await expect(menu).toBeVisible();
  expect(await listedSections(page)).toEqual(['account']);
  await expect(menu.getByRole('link', { name: 'USD Prime' })).toHaveCount(0);
  // The notice on `/` points nowhere, as there are no vaults to go to.
  await expect(page.getByTestId('dfiusd-not-on-chain')).toBeVisible();
  await expect(page.getByRole('link', { name: 'go to the vaults →' })).toHaveCount(0);

  for (const path of ['/vaults', `/vaults/${USD_PRIME.vault}`, '/dfiusd']) {
    await page.goto(path);
    await expect(page.getByText('Page not found')).toBeVisible();
    await expect(page.getByTestId('vault-list')).toHaveCount(0);
    await expect(page.getByTestId('vault-page')).toHaveCount(0);
  }

  // The drawer on a phone lists the same.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/account');
  await page.getByRole('button', { name: 'menu', exact: true }).click();
  await expect(menu).toBeVisible();
  expect(await listedSections(page)).toEqual(['account']);
  await expect(menu.getByRole('link', { name: 'USD Prime' })).toHaveCount(0);
});
