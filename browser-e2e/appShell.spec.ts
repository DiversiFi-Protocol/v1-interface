import type { Page } from '@playwright/test';

import { ACCOUNTS, USD_PRIME } from './chain';
import { expect, test } from './test';
import { openConnected } from './wallet';

/**
 * The app shell (`src/design/AppShell.tsx`) on the e2e chain, a network that lists USD Prime and has no DFiUSD pool:
 * the side menu lists the sections this network has (`src/design/sections.ts`) under the account block, every page
 * opens inside the shell on a wide screen and on a phone, where the menu is a drawer, and the wallet button is in reach
 * on every page.
 *
 * Plain version: this checks the menu shows the right parts of the app, that each part opens with the menu and the
 * wallet button around it, on a computer and on a phone, and that the wallet can be connected from every part.
 */
const vaultPath = `/vaults/${USD_PRIME.vault}`;
const VIEWPORTS = {
  desktop: { width: 1440, height: 1000 },
  phone: { width: 390, height: 844 },
} as const;

/** Every page of the shell on this network: its address, the section it belongs to and the page's test id. */
const SHELL_PAGES = [
  // `/` on a network without the DFiUSD pool is the notice that says so, outside every section.
  { path: '/', section: null, pageTestId: 'dfiusd-not-on-chain' },
  // There is no page listing every vault: `/vaults` opens the USD Prime vault's page, as the side menu's entry does.
  { path: '/vaults', section: 'vaults', pageTestId: 'vault-page' },
  { path: vaultPath, section: 'vaults', pageTestId: 'vault-page' },
  // The Account page is no section: the account block above the sections opens it.
  { path: '/account', section: null, pageTestId: 'account-page' },
  { path: '/no-such-page', section: null, pageTestId: 'not-found' },
] as const;

const sectionsMenu = (page: Page) => page.getByRole('navigation', { name: 'sections' });

/** The ids of the sections the side menu lists, in order. */
const listedSections = (page: Page) =>
  page
    .getByTestId(/^section-link-/)
    .evaluateAll((links) =>
      links.map((link) => link.getAttribute('data-testid')!.replace('section-link-', ''))
    );

// Intent: the captain asked to remove the "my portfolio overview" part of the menu and put the account at the top left
// instead; the account block's own tests are in account.spec.ts.
test('on a network with vaults and no DFiUSD pool, the side menu lists Vaults under the account block', async ({
  page,
}) => {
  await page.goto('/');
  await expect(sectionsMenu(page)).toBeVisible();
  expect(await listedSections(page)).toEqual(['vaults']);
  await expect(page.getByTestId('app-menu').getByRole('heading')).toHaveText(['vaults']);
  const menuTop = page.getByTestId('app-menu').locator(':scope > :first-child');
  await expect(menuTop.getByTestId('account-block')).toBeVisible();
  await expect(
    sectionsMenu(page).getByRole('link', { name: 'USD Prime', exact: true })
  ).toBeVisible();

  // The test chain is built without a deployment record, so it has no reserve manager: DFiUSD has nothing to show
  // and no route either.
  await page.goto('/dfiusd');
  await expect(page.getByTestId('not-found')).toBeVisible();
  await expect(page.getByTestId('section-link-dfiusd')).toHaveCount(0);
});

// Intent: Stephen asked for the logo in the top left corner, as part of the side menu
// (docs/decisions/2026-12-20-logo-at-the-top-left-of-the-menu.md).
test('the logo is in the top left corner, at the head of the side menu, on a desktop and in the phone drawer', async ({
  page,
}) => {
  const menuLogo = page.getByTestId('app-menu').getByRole('link', { name: 'DiversiFi home' });
  const topBarLogo = page.getByRole('banner').getByRole('link', { name: 'DiversiFi home' });
  const expectLogoInTheCorner = async () => {
    // The whole logo in view: the drawer has finished sliding in.
    await expect(menuLogo).toBeInViewport({ ratio: 1 });
    await expect(menuLogo).toHaveText('diversifi');
    const logo = (await menuLogo.boundingBox())!;
    const accountBlock = (await page.getByTestId('account-block').boundingBox())!;
    expect(logo.x).toBeLessThan(32);
    expect(logo.y).toBeLessThan(32);
    expect(logo.y + logo.height).toBeLessThanOrEqual(accountBlock.y);
  };

  await page.goto('/account');
  await expectLogoInTheCorner();
  // One logo on a wide screen, not a second one in the top bar.
  await expect(topBarLogo).toHaveCount(0);

  // On a phone the closed drawer hides the menu's logo, so the top bar shows the mark.
  await page.setViewportSize(VIEWPORTS.phone);
  await expect(topBarLogo).toBeInViewport({ ratio: 1 });
  await expect(menuLogo).toHaveCount(0);
  await page.getByRole('button', { name: 'menu', exact: true }).click();
  await expectLogoInTheCorner();
});

for (const [viewportName, viewport] of Object.entries(VIEWPORTS)) {
  test(`every page opens inside the shell on a ${viewportName}, with the connect control in reach`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    for (const { path, section, pageTestId } of SHELL_PAGES) {
      await page.goto(path);
      await expect(page.getByTestId(pageTestId)).toBeVisible();

      // The side menu: beside the page on a wide screen, behind the menu button on a phone.
      const menu = sectionsMenu(page);
      if (viewportName === 'phone') {
        await expect(menu).toBeHidden();
        await page.getByRole('button', { name: 'menu', exact: true }).click();
      }
      await expect(menu).toBeVisible();
      expect(await listedSections(page)).toEqual(['vaults']);
      if (section == null) {
        await expect(menu.locator('[aria-current="page"]')).toHaveCount(0);
      } else {
        await expect(menu.getByTestId(`section-link-${section}`)).toHaveAttribute(
          'aria-current',
          'page'
        );
      }
      if (viewportName === 'phone') {
        await page.keyboard.press('Escape');
        await expect(menu).toBeHidden();
      }

      // The wallet button is in the top bar of every page, and opens the wallet list.
      const connect = page.getByRole('banner').getByRole('button', { name: 'connect wallet' });
      await expect(connect).toBeInViewport();
      await connect.click();
      await expect(page.getByRole('button', { name: 'MetaMask' })).toBeVisible();
    }
  });
}

// A link to `/vaults`, such as the one given for the hosted devnet, loads the USD Prime Vault rather than a 404.
test('/vaults opens the USD Prime vault page, and going back skips it', async ({ page }) => {
  await page.goto('/account');
  await page.goto('/vaults');
  await expect(page).toHaveURL(new RegExp(`${vaultPath}$`));
  await expect(page.getByTestId('vault-page-name')).toContainText('USD Prime Vault');

  await page.goBack();
  await expect(page).toHaveURL(/\/account$/);
});

test('on a phone the menu moves between sections and folds away after each choice', async ({
  page,
}) => {
  await page.setViewportSize(VIEWPORTS.phone);
  await page.goto('/account');
  const menu = sectionsMenu(page);
  const menuButton = page.getByRole('button', { name: 'menu', exact: true });
  await expect(menuButton).toHaveAttribute('aria-expanded', 'false');

  await menuButton.click();
  await expect(menuButton).toHaveAttribute('aria-expanded', 'true');
  await menu.getByRole('link', { name: 'USD Prime', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${vaultPath}$`));
  await expect(page.getByTestId('vault-page')).toBeVisible();
  await expect(menu).toBeHidden();

  await menuButton.click();
  await page.getByRole('button', { name: 'close menu' }).click();
  await expect(menu).toBeHidden();
});

test('a connected wallet stays connected across every section, and Account reads its position', async ({
  page,
}) => {
  const holder = ACCOUNTS.whitelistedDepositor;
  await openConnected(page, '/', holder);
  const connected = page
    .getByRole('banner')
    .getByRole('button', { name: `connected as ${holder}. disconnect` });

  await sectionsMenu(page).getByRole('link', { name: 'USD Prime', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${vaultPath}$`));
  await expect(page.getByTestId('vault-page')).toBeVisible();
  await expect(connected).toBeVisible();

  await page.getByTestId('account-block').click();
  await expect(page.getByTestId('account-page')).toBeVisible();
  await expect(connected).toBeVisible();
  await expect(page.getByTestId('account-address')).toHaveText(holder);
  const position = page.getByTestId('account-vault');
  await expect(position).toHaveAttribute('data-vault', USD_PRIME.vault.toLowerCase());
  await expect(position.getByTestId('account-vault-position')).toHaveText('None');
  // No DFiUSD on this network, so no DFiUSD holding either.
  await expect(page.locator('[data-testid="account-holding"][data-holding="dfiusd"]')).toHaveCount(
    0
  );

  await position.getByRole('link', { name: 'open →' }).click();
  await expect(page).toHaveURL(new RegExp(`${vaultPath}$`));
  await expect(page.getByTestId('vault-page')).toBeVisible();
  await expect(connected).toBeVisible();

  // The wallet button disconnects from any section.
  await connected.click();
  await expect(
    page.getByRole('banner').getByRole('button', { name: 'connect wallet' })
  ).toBeVisible();
});
