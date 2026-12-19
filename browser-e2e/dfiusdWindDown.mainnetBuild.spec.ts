import { ACCOUNTS } from './chain';
import { expect, test } from './test';
import { openConnected } from './wallet';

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
  // The new tab stays off the internet too: its request to Substack is read here, then refused.
  const substackRequestAddress = new Promise<string>((resolve) =>
    context.route(/^https:\/\/diversifi\.substack\.com\//, async (route) => {
      resolve(route.request().url());
      await route.abort();
    })
  );
  await page.goto('/dfiusd');
  const notice = page.getByRole('region', { name: 'DFiUSD v1 notice' });

  await notice.getByRole('textbox', { name: 'your email' }).fill('saver@example.com');
  const newTab = context.waitForEvent('page');
  await notice.getByRole('button', { name: 'subscribe' }).click();

  await newTab;
  const subscribeAddress = new URL(await substackRequestAddress);
  expect(subscribeAddress.origin + subscribeAddress.pathname).toBe(SUBSTACK_SUBSCRIBE_PAGE);
  expect(subscribeAddress.searchParams.get('email')).toBe('saver@example.com');
  await expect(page).toHaveURL(/\/dfiusd$/);
});

// Intent: the standing ruling that what sits on the page lines up; on a phone the notice keeps to the swap screen's
// edges below it rather than reaching past the page's margin.
test('on a phone the notice lines up with the swap screen below it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/dfiusd');
  const notice = page.getByRole('region', { name: 'DFiUSD v1 notice' });
  const swapScreen = page.getByRole('region', { name: 'swap, mint and redeem' });
  await expect(notice).toBeVisible();
  await expect(swapScreen).toBeVisible();

  const noticeBox = (await notice.boundingBox())!;
  const swapScreenBox = (await swapScreen.boundingBox())!;
  expect(noticeBox.x).toBe(swapScreenBox.x);
  expect(noticeBox.x + noticeBox.width).toBe(swapScreenBox.x + swapScreenBox.width);
});

// Intent: the ask to turn off buying and minting DFiUSD v1, with a notice there that it is being deprecated. Selling and
// redeeming stay on, so a holder can still leave.
test('buying and minting are off and say DFiUSD v1 is being deprecated, while selling and redeeming stay on', async ({
  page,
}) => {
  await openConnected(page, '/dfiusd', ACCOUNTS.screenedDepositor);
  const swapScreen = page.getByRole('region', { name: 'swap, mint and redeem' });
  const deprecationLine = swapScreen.getByText('DFiUSD v1 is being deprecated.');

  // Selling: pay DFiUSD, receive a coin.
  await expect(swapScreen.getByRole('combobox', { name: 'receive' })).toBeVisible();
  await swapScreen.getByRole('textbox', { name: 'you pay' }).fill('5');
  await expect(swapScreen.getByRole('textbox', { name: 'you pay' })).toHaveValue('5');
  await expect(deprecationLine).toHaveCount(0);

  // Buying: pay a coin, receive DFiUSD.
  await swapScreen
    .getByRole('button', { name: 'switch what you pay and what you receive' })
    .click();
  await expect(swapScreen.getByRole('combobox', { name: 'pay with' })).toBeDisabled();
  await expect(swapScreen.getByRole('textbox', { name: 'you pay' })).toBeDisabled();
  await expect(deprecationLine).toBeVisible();
  await expect(swapScreen.getByRole('button', { name: 'review swap' })).toBeDisabled();

  await swapScreen.getByRole('tab', { name: 'mint & redeem' }).click();
  await swapScreen.getByRole('textbox', { name: 'you give' }).fill('5');
  await expect(swapScreen.getByRole('textbox', { name: 'you give' })).toHaveValue('5');
  await expect(deprecationLine).toHaveCount(0);

  await swapScreen.getByRole('button', { name: 'switch to mint' }).click();
  await expect(swapScreen.getByRole('textbox', { name: 'value to add' })).toBeDisabled();
  await expect(deprecationLine).toBeVisible();
  await expect(swapScreen.getByRole('button', { name: 'review mint' })).toBeDisabled();
});
