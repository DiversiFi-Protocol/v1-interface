import { ACCOUNTS } from './chain';
import { expect, test } from './test';
import { openConnected } from './wallet';

/*
 * The Ethereum build served by a plain file server, so nothing says where the visitor is, as when a deploy ever serves
 * the site past its Worker. Intent: the block on transacting from an unauthorized jurisdiction holds then too, and the
 * page says why (docs/decisions/2026-12-27-unauthorized-jurisdictions-view-under-a-banner.md). A page that took a
 * missing answer for a yes fails here.
 *
 * Plain version: when the site cannot tell where a visitor is, nobody can transact, and the button says so.
 */
test('an Ethereum page that was not told where its visitor is cannot transact, says so and offers a reload', async ({
  page,
}) => {
  await page.goto('/dfiusd');
  const swapScreen = page.getByRole('region', { name: 'swap, mint and redeem' });
  await expect(swapScreen).toContainText('connect a wallet to see your balance.');

  await openConnected(page, '/dfiusd', ACCOUNTS.screenedDepositor);
  for (const mode of ['swap', 'mint & redeem']) {
    await swapScreen.getByRole('tab', { name: mode }).click();
    const submit = page.getByTestId('dfiusd-submit');
    await expect(submit).toHaveText('we could not check your location');
    await expect(submit).toBeDisabled();
  }
  // Nobody was found to be somewhere unauthorized, so the banner, which says exactly that, stays away.
  await expect(page.getByTestId('jurisdiction-banner')).toHaveCount(0);

  const opened = page.waitForEvent('load');
  await swapScreen.getByRole('button', { name: 'reload' }).click();
  await opened;
  await expect(swapScreen).toContainText('connect a wallet to see your balance.');
});
