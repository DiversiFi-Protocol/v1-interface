import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { MAINNET_BUILD_DIR } from './servers';
import { expect, test } from './test';

/**
 * The production bundle, built in the mainnet mode as `pnpm build` builds it for app.diversifi.tech, with
 * `VITE_DEVNET_WALLET=true` and its labels in the environment anyway (playwright.config.ts). The devnet wallet must
 * not be offered, and none of its code may be in the bundle at all.
 *
 * Plain version: the real website never has the test wallet, even if someone switches it on by mistake when building.
 */
const buildDir = fileURLToPath(new URL(`../${MAINNET_BUILD_DIR}`, import.meta.url));

/** Every file of the build, as text. */
const builtFiles = (directory: string): { path: string; text: string }[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return builtFiles(path);
    return /\.(js|css|html)$/.test(entry.name) ? [{ path, text: readFileSync(path, 'utf8') }] : [];
  });

test('a mainnet build has no devnet wallet, in the page or in the bundle', async ({ page }) => {
  const traces = [
    'Devnet wallet',
    'devnet-wallet',
    'devnetWallet',
    'Whitelisted depositor',
    // The last of anvil's default accounts, which only the devnet wallet lists.
    '0xa0Ee7A142d267C1f36714E4a8F75612F20a79720',
  ];
  const files = builtFiles(buildDir);
  expect(files.length).toBeGreaterThan(0);
  const found = files.flatMap(({ path, text }) =>
    traces.filter((trace) => text.includes(trace)).map((trace) => `${trace} in ${path}`)
  );
  expect(found).toEqual([]);

  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'app' })).toContainText('ETHEREUM');
  await page.getByRole('button', { name: 'connect wallet', exact: true }).first().click();
  await expect(page.getByRole('button', { name: 'MetaMask' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Devnet wallet/ })).toHaveCount(0);
  await expect(page.getByLabel('Devnet wallet account')).toHaveCount(0);
});
