import type { Page } from '@playwright/test';

import { ACCOUNTS } from './chain';
import { expect } from './test';
import { moveWalletToNetwork, openConnected } from './wallet';

/** Polygon, which no build of the app is for. */
const ANOTHER_NETWORK = '0x89';

/** The words a build must use for its network, and words of another network it must not show. */
interface NetworkWords {
  label: string;
  inSentence: string;
  switchTo: string;
  neverSays: RegExp;
}

/** Without a wallet: the top bar on a desktop, the menu on a phone, and the line under connect wallet. */
export async function expectNetworkNamedBeforeConnecting(page: Page, words: NetworkWords) {
  await page.goto('/');
  await expect(page.getByRole('banner')).toContainText(words.label);
  await expect(page.getByRole('region', { name: 'swap, mint and redeem' })).toContainText(
    `${words.inSentence} only. Connecting doesn't move any funds.`
  );
  await expect(page.locator('body')).not.toContainText(words.neverSays);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'menu', exact: true }).click();
  await expect(page.getByTestId('app-menu')).toContainText(`network · ${words.label}`);
}

/** With a wallet on another network: the screen names the network it needs, and its button moves the wallet there. */
export async function expectWalletSentToTheNetwork(page: Page, words: NetworkWords) {
  await openConnected(page, '/', ACCOUNTS.screenedDepositor);
  await expect(page.getByRole('banner')).toContainText(words.label);

  await moveWalletToNetwork(page, ANOTHER_NETWORK);
  const swapScreen = page.getByRole('region', { name: 'swap, mint and redeem' });
  await expect(swapScreen).toContainText('your wallet is on another network.');
  await swapScreen.getByTestId('dfiusd-network-info').hover();
  await expect(swapScreen.getByTestId('dfiusd-network-info-text')).toHaveText(
    `DFiUSD and the reserve contract are on ${words.inSentence}. Switch networks in your wallet to continue.`
  );
  await expect(page.locator('body')).not.toContainText(words.neverSays);

  await swapScreen
    .getByRole('button', { name: `switch to ${words.switchTo}`, exact: true })
    .click();
  await expect(page.getByRole('banner')).toContainText(words.label);
  await expect(swapScreen).not.toContainText('your wallet is on another network.');
}
