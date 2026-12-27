import { expectNotes, serviceBehind, watchNotes } from './failedReads';
import { expect, test } from './test';
import { openConnected } from './wallet';

/**
 * The wallet's points in the production bundle, built in the mainnet mode as `pnpm build` builds it for
 * app.diversifi.tech (playwright.config.ts).
 *
 * Intent: the app's mainnet build reads a wallet's points in the Ethereum mainnet campaigns from the live indexer at
 * dfi-indexer.bravolabs.xyz.
 *
 * Intent: a note that something did not load stays up until a read answers, rather than going each time the page asks
 * again.
 *
 * Every other outside request is refused (`./test`). The live indexer's answer is a recording: what it served for this
 * wallet on 2026-12-20, one of the three that earned points.
 *
 * Plain version: on the real website, a wallet that earned points sees them beside its account and on its account page.
 */
const EARNER = '0xD0D0316B541AFd034dEeeD0aE5B4229e1231d0d0';
const LIVE_POINTS_ADDRESS =
  'https://dfi-indexer.bravolabs.xyz/v1/points/1/0xd0d0316b541afd034deeed0ae5b4229e1231d0d0';
const RECORDED_ANSWER = {
  chainId: 1,
  wallet: '0xd0d0316b541afd034deeed0ae5b4229e1231d0d0',
  asOf: 1797814800,
  indexedThrough: { timestamp: 1797815207, blockNumber: 26675366 },
  points: '4696818527432319573259553',
  accounts: [
    {
      activity: 'dfiusd-liquidity',
      pool: '0x2325eda3395e5cdd5748fe7700bc40d4fcd58936c9f81939f1b567a1e1207908',
      points: '1255079083564384529700495',
    },
    {
      activity: 'dfiusd-liquidity',
      pool: '0x7a3a53e9eb87bac8f20e341d0aac8248f571711b674579c4bd1ae4862ade0354',
      points: '747161678015307839851586',
    },
    {
      activity: 'dfiusd-liquidity',
      pool: '0x8a6318ef594406e8db95013540079c7a8d7bd7537614f8470bfe72ea34e8a7c6',
      points: '1284434676506000420771610',
    },
    {
      activity: 'dfiusd-liquidity',
      pool: '0x98a540005c95518e0e684ecc1772904c20d1b7820c4638ac864201223f4ed6c8',
      points: '677436876099156435345562',
    },
    {
      activity: 'dfiusd-liquidity',
      pool: '0xd52008bbbf199d0f94e6fabb20ed8cf016840bb25f81e489085069aac936bf96',
      points: '732706213247470347590300',
    },
  ],
};

// The page writes the hour in the reader's time zone.
test.use({ timezoneId: 'UTC' });

test('on mainnet a wallet that earned points sees them from the live indexer', async ({ page }) => {
  await page.route(LIVE_POINTS_ADDRESS, (route) => route.fulfill({ json: RECORDED_ANSWER }));
  await openConnected(page, '/', EARNER);

  const block = page.getByTestId('app-menu').getByTestId('account-block');
  await expect(block.getByTestId('account-block-points')).toHaveText('4,696,818.52 points');

  await block.click();
  await expect(page.getByTestId('account-points')).toHaveText('4,696,818.52');
  await expect(page.getByTestId('account-points-as-of')).toHaveText('as of Dec 21, 1:00 AM');
  await expect(page.getByTestId('account-points-row').getByRole('definition')).toHaveText([
    '1,255,079.08',
    '747,161.67',
    '1,284,434.67',
    '677,436.87',
    '732,706.21',
  ]);
});

test('that the points did not load stays said while they are asked for again, until they load', async ({
  page,
}) => {
  await page.route(LIVE_POINTS_ADDRESS, (route) => route.fulfill({ json: RECORDED_ANSWER }));
  const indexer = await serviceBehind(page, { url: LIVE_POINTS_ADDRESS });
  indexer.refuse();
  await page.clock.install();
  await openConnected(page, '/account', EARNER);
  const note = {
    '[aria-labelledby="account-points"]': 'Your points did not load. They show when they do.',
  };
  await expectNotes(page, note);

  indexer.hold();
  const replacedNotes = await watchNotes(page, note);
  await page.clock.fastForward('00:30');
  await indexer.isAsked();
  await page.clock.runFor(1000);
  expect(await replacedNotes()).toEqual({});

  await indexer.answer();
  await expect(page.getByTestId('account-points')).toHaveText('4,696,818.52');
  await expect(page.getByTestId('account-page')).not.toContainText('did not load');
});
