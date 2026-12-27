import { ACCOUNTS } from './chain';
import { expect, test } from './test';
import { openConnected } from './wallet';

/*
 * The reserve page on Ethereum, where the reserve is the v1 pool. Intent: panels the main app shows only for the v2
 * reserve manager stay off Ethereum. Requests to outside services are refused here, so the page's frame is checked and
 * no figure is.
 */
test('on mainnet the reserve page keeps what the v1 pool answers and no v2 panel', async ({
  page,
}) => {
  await page.goto('/dfiusd');
  const reserve = page.getByTestId('dfiusd-reserve');
  await expect(reserve.getByTestId('reserve-total')).toBeVisible();
  await expect(reserve.getByRole('heading', { name: 'reserve assets' })).toBeVisible();
  await expect(reserve.getByRole('heading', { name: 'composition' })).toBeVisible();
  await expect(reserve.getByTestId('dfiusd-trust-strip')).toHaveCount(0);
  await expect(reserve.getByTestId('dfiusd-governance-section')).toHaveCount(0);
  await expect(reserve.getByRole('heading', { name: 'protocol activity' })).toHaveCount(0);
  await expect(reserve.getByTestId('reserve-stat-surplus')).toHaveCount(0);
});

// Intent: the backing panel says LIVE with a time only while its reserve figures have been read, and says plainly when
// they could not be. Ethereum cannot be reached here, so nothing is read.
test('with Ethereum unreachable no part of the page passes a coin’s usual share off as the reserve’s', async ({
  page,
}) => {
  await openConnected(page, '/dfiusd', ACCOUNTS.screenedDepositor);

  const backing = page.getByRole('complementary', { name: 'backing' });
  await expect(backing).toContainText('COULD NOT BE READ');
  await expect(backing).toContainText('could not read the reserve contract');
  await expect(backing).not.toContainText('LIVE');
  await expect(backing).not.toContainText('UTC');
  await expect(backing).not.toContainText(/\d%/);
  await expect(backing.getByRole('link', { name: /^USDC\./ })).toBeVisible();
  await expect(backing.getByRole('link', { name: /percent of the reserve/ })).toHaveCount(0);

  const swapScreen = page.getByRole('region', { name: 'swap, mint and redeem' });
  await swapScreen.getByRole('tab', { name: 'mint & redeem' }).click();
  await expect(swapScreen).toContainText('USDC-');
  await expect(swapScreen).not.toContainText(/\d%/);
});
