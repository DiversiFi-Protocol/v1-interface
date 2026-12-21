import { ACCOUNTS } from './chain';
import { expect, test } from './test';
import { openConnected } from './wallet';

/*
 * The DFiUSD page on the v2 reserve manager, as the devnet serves it. Intent: the notice that DFiUSD v1 is winding down
 * and buying and minting being off are about v1, so a page that runs on v2 keeps neither (the Ethereum build's are
 * checked in `dfiusdWindDown.mainnetBuild.spec.ts`).
 */
test('the DFiUSD page on the v2 reserve manager carries no v1 wind-down notice', async ({
  page,
}) => {
  await page.goto('/dfiusd');

  await expect(page.getByTestId('dfiusd-reserve').getByTestId('dfiusd-trust-strip')).toBeVisible();
  await expect(page.getByRole('region', { name: 'DFiUSD v1 notice' })).toHaveCount(0);
});

test('on the v2 reserve manager buying and minting stay on, with no deprecation line', async ({
  page,
}) => {
  await openConnected(page, '/dfiusd', ACCOUNTS.screenedDepositor);
  const swapScreen = page.getByRole('region', { name: 'swap, mint and redeem' });

  // The swap tab opens on buying: pay a coin, receive DFiUSD.
  await expect(swapScreen.getByRole('combobox', { name: 'pay with' })).toBeEnabled();
  await swapScreen.getByRole('textbox', { name: 'you pay' }).fill('5');
  await expect(swapScreen.getByRole('textbox', { name: 'you pay' })).toHaveValue('5');

  await swapScreen.getByRole('tab', { name: 'mint & redeem' }).click();
  await swapScreen.getByRole('textbox', { name: 'value to add' }).fill('5');
  await expect(swapScreen.getByRole('textbox', { name: 'value to add' })).toHaveValue('5');
  await expect(swapScreen.getByText('DFiUSD v1 is being deprecated.')).toHaveCount(0);
});
