import type { Address } from 'viem';

import { ACCOUNTS } from './chain';
import { expectExplorerLinks } from './explorerLinks';
import { startSepoliaCopy } from './sepoliaCopy';
import { expect, test } from './test';
import { openConnected } from './wallet';

/*
 * The testnet build, as `pnpm build:testnet` makes it for testnet.diversifi.tech. Intent: every explorer link opens
 * Sepolia's Etherscan, and no link offers the website's reserve page, which reads Ethereum's reserve, as the
 * testnet's.
 */
const SEPOLIA_EXPLORER = 'https://sepolia.etherscan.io';
/** The testnet's three test coins, TK0, TK1 and TK2. */
const TEST_COINS: Address[] = [
  '0xa814D1722125151c1BcD363E79a60d59BFb8F53e',
  '0x1537e0CD1eAC6Dc732d0847139d9eACAEc323Db0',
  '0x8E9c43c72ab3a49Fdd242e5BB44B337e94979dd1',
];

test('the testnet build links to Sepolia’s Etherscan and to no reserve page', async ({ page }) => {
  await expectExplorerLinks(page, { explorer: SEPOLIA_EXPLORER, coins: TEST_COINS });
  await expect(page.getByRole('link', { name: 'check the reserve' })).toHaveCount(0);
});

test.describe('with a wallet that redeems on a copy of Sepolia', () => {
  let sepolia: Awaited<ReturnType<typeof startSepoliaCopy>>;
  test.beforeAll(async () => {
    sepolia = await startSepoliaCopy();
  });
  test.afterAll(() => sepolia.stop());

  test('each transaction’s link opens it on Sepolia’s Etherscan', async ({ page, context }) => {
    await context.route(/etherscan\.io\//, (route) => route.fulfill({ body: 'an explorer page' }));
    await sepolia.answerPage(page);
    await sepolia.giveDfiusd(ACCOUNTS.screenedDepositor, '90');
    await sepolia.pauseMining();
    const allowancesRead = sepolia.pageReadsAllowances(page, ACCOUNTS.screenedDepositor);
    await openConnected(page, '/', ACCOUNTS.screenedDepositor, sepolia.rpcUrl);
    await allowancesRead;

    const swapScreen = page.getByRole('region', { name: 'swap, mint and redeem' });
    await swapScreen.getByRole('tab', { name: 'mint & redeem' }).click();
    await swapScreen.getByRole('textbox', { name: 'you give' }).fill('5');
    await swapScreen.getByRole('button', { name: 'review redeem' }).click();
    await swapScreen.getByRole('button', { name: 'confirm', exact: true }).click();

    // Each transaction waits until it is mined here, so its own message is on the screen when its link is pressed.
    for (const message of [
      'TK0 Token approval has been submitted',
      'TK1 Token approval has been submitted',
      'TK2 Token approval has been submitted',
      'Burn has been submitted',
    ]) {
      const hash = await sepolia.mineNextTransaction();
      const toast = page.getByRole('listitem').filter({ hasText: message });
      const opening = page.waitForEvent('popup');
      await toast.getByRole('button', { name: 'View tx' }).click();
      const explorerPage = await opening;
      await expect(explorerPage).toHaveURL(`${SEPOLIA_EXPLORER}/tx/${hash}`);
      await explorerPage.close();
      // The next message takes this one's place, so this one has to be gone before the next is due.
      await expect(toast).toHaveCount(0);
    }

    await expect(swapScreen.getByText('CONFIRMED', { exact: true })).toBeVisible();
    await expect(swapScreen.getByRole('link', { name: /etherscan/ })).toHaveAttribute(
      'href',
      `${SEPOLIA_EXPLORER}/address/${ACCOUNTS.screenedDepositor}`
    );
    await expect(page.getByRole('link', { name: 'check the reserve' })).toHaveCount(0);
  });
});
