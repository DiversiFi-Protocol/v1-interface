import type { Page } from '@playwright/test';
import type { Address } from 'viem';

import { RESERVE } from './sepoliaCopy';
import { expect } from './test';

/**
 * The start page's explorer links, all of them: each coin's balance in the reserve, the reserve contract and each
 * coin's own contract, on `explorer` and nowhere else.
 */
export async function expectExplorerLinks(
  page: Page,
  { explorer, coins }: { explorer: string; coins: Address[] }
) {
  await page.goto('/');
  await expect
    .poll(() =>
      page
        .locator('a[href*="etherscan"]')
        .evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href).sort())
    )
    .toEqual(
      [
        ...coins.map((coin) => `${explorer}/token/${coin}?a=${RESERVE}`),
        `${explorer}/address/${RESERVE}`,
        ...coins.map((coin) => `${explorer}/address/${coin}`),
      ].sort()
    );
}
