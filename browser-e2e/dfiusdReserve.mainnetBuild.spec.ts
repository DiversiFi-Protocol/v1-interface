import { expect, test } from './test';

/*
 * The reserve page on Ethereum, where the reserve is the v1 pool. Intent: the plan the captain approved, under which
 * panels the main app shows only for the v2 reserve manager stay off Ethereum. Requests to outside services are
 * refused here, so the page's frame is checked and no figure is.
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
