import { expect, test } from './test';

/*
 * The DFiUSD page's notice that DFiUSD v1 is winding down, in the Ethereum build, where the page runs on the v1
 * BackingPool. Intent: the ask for a notice on the DFiUSD page saying v1 is winding down and that v2's release will be
 * announced, with a way to subscribe for updates: DiversiFi's X account, or a mail form that subscribes to its Substack.
 */
const X_PROFILE = 'https://x.com/0xDiversiFi';
const SUBSTACK_SUBSCRIBE_PAGE = 'https://diversifi.substack.com/subscribe';

for (const address of ['/', '/dfiusd']) {
  test(`${address} says DFiUSD v1 is winding down and offers updates on v2`, async ({ page }) => {
    await page.goto(address);

    const notice = page.getByRole('region', { name: 'DFiUSD v1 notice' });
    await expect(notice).toContainText('DFiUSD v1 is winding down.');
    await expect(notice).toContainText('subscribe for updates on the v2 release.');
    await expect(notice.getByRole('textbox', { name: 'your email' })).toBeVisible();
    await expect(notice.getByRole('button', { name: 'subscribe' })).toBeVisible();
    const followOnX = notice.getByRole('link', { name: 'follow on X' });
    await expect(followOnX).toHaveAttribute('href', X_PROFILE);
    await expect(followOnX).toHaveAttribute('target', '_blank');
  });
}

test('subscribe opens the Substack subscribe page in a new tab with the typed email', async ({
  page,
  context,
}) => {
  // The test's own pages stay off the internet: the new tab's request is read here, then refused.
  const substackRequest = new Promise<{ url: string; fromNewTab: boolean }>((resolve) =>
    context.route(/^https:\/\/diversifi\.substack\.com\//, async (route) => {
      resolve({ url: route.request().url(), fromNewTab: route.request().frame().page() !== page });
      await route.abort();
    })
  );
  await page.goto('/dfiusd');
  const notice = page.getByRole('region', { name: 'DFiUSD v1 notice' });

  await notice.getByRole('textbox', { name: 'your email' }).fill('saver@example.com');
  await notice.getByRole('button', { name: 'subscribe' }).click();

  const { url, fromNewTab } = await substackRequest;
  const subscribeAddress = new URL(url);
  expect(subscribeAddress.origin + subscribeAddress.pathname).toBe(SUBSTACK_SUBSCRIBE_PAGE);
  expect(subscribeAddress.searchParams.get('email')).toBe('saver@example.com');
  expect(fromNewTab).toBe(true);
  await expect(page).toHaveURL(/\/dfiusd$/);
});
