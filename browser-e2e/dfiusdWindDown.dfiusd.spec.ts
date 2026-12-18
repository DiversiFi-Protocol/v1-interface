import { expect, test } from './test';

/*
 * The DFiUSD page on the v2 reserve manager, as the devnet serves it. Intent: the notice that DFiUSD v1 is winding down
 * speaks of v1, so a page that runs on v2 does not carry it (the Ethereum build's notice is checked in
 * `dfiusdWindDown.mainnetBuild.spec.ts`).
 */
test('the DFiUSD page on the v2 reserve manager carries no v1 wind-down notice', async ({
  page,
}) => {
  await page.goto('/dfiusd');

  await expect(page.getByTestId('dfiusd-reserve').getByTestId('dfiusd-trust-strip')).toBeVisible();
  await expect(page.getByRole('region', { name: 'DFiUSD v1 notice' })).toHaveCount(0);
});
