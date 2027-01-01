import { encodeAbiParameters, keccak256 } from 'viem';

import { shortAddress, unitsText } from './accountFigures';
import { onSnapshot, publicClient, testClient, USD_PRIME, world } from './chain';
import { type PointsSchedule, startIndexer } from './indexer';
import { INDEXER_PORT } from './servers';
import { expect, test } from './test';
import { passTime } from './usdPrimeChain';
import { openConnected } from './wallet';

/**
 * The wallet's points in the account block and on the Account page, read from DiversiFi's own indexer keeping a
 * points ledger for the world's DFiUSD/mUSDC Uniswap v4 pool. The contract that put that pool's liquidity in is the
 * pool's only liquidity provider, so it is the wallet that earns, and the page is opened as that wallet.
 *
 * Intent: the Account page shows the wallet's points among its figures, and every page shows them in the top left
 * corner, beside the link to the account.
 *
 * Plain version: this runs the real points service on the test chain and checks that the points it counts for a
 * wallet show next to the account box on every page and on the account page.
 */
const ACTIVITY = 'dfiusd-liquidity';
const HOUR_SECONDS = 3_600;
const POINT_DECIMALS = 18;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const PHONE = { width: 390, height: 844 };

// The page writes the hour in the reader's time zone; the browser here reads UTC.
test.use({ timezoneId: 'UTC' });

/** An hour boundary as the page writes it in UTC: "Dec 19, 9:00 PM". */
const hourText = (unixSeconds: number) => {
  const date = new Date(unixSeconds * 1000);
  const hour = date.getUTCHours();
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${hour % 12 === 0 ? 12 : hour % 12}:00 ${hour < 12 ? 'AM' : 'PM'}`;
};

/** A Uniswap v4 pool's id: the hash of its key (`PoolIdLibrary.toId`). */
const poolIdOf = (key: {
  currency0: string;
  currency1: string;
  fee: number;
  tickSpacing: number;
  hooks: string;
}) =>
  keccak256(
    encodeAbiParameters(
      [
        { type: 'address' },
        { type: 'address' },
        { type: 'uint24' },
        { type: 'int24' },
        { type: 'address' },
      ],
      [
        key.currency0 as `0x${string}`,
        key.currency1 as `0x${string}`,
        key.fee,
        key.tickSpacing,
        key.hooks as `0x${string}`,
      ]
    )
  );

type PointsAnswer = { asOf: number | null; points: string; accounts: { points: string }[] };

test('the points the indexer counts for a wallet show beside the account block and on the account page', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await onSnapshot(async () => {
    const { swapVenue } = world();
    const earner = swapVenue.poolOperator;
    const poolId = poolIdOf(swapVenue.pools.mUSDC);
    // One point a second from the start of the current hour, and two hours on the chain after it: the ledger settles
    // on the hour, so it stands exactly at the second boundary.
    // Passing time on an idle or freshly loaded chain counts from the clock, not from its newest block, so mine one
    // first: the hour read below is then the one the two hours start from.
    await testClient.mine({ blocks: 1 });
    const head = await publicClient.getBlock();
    const periodStart = Math.floor(Number(head.timestamp) / HOUR_SECONDS) * HOUR_SECONDS;
    const schedule: PointsSchedule = {
      chainId: await publicClient.getChainId(),
      startBlock: 1,
      activities: [
        {
          id: ACTIVITY,
          kind: 'uniswap-v4-liquidity',
          weights: { liquidity: 8_000, token0: 1_000, token1: 1_000 },
          pools: [
            {
              poolId,
              periods: [
                { start: periodStart, end: periodStart + 2 * 86_400, pointsPerDay: '86400' },
              ],
            },
          ],
        },
      ],
    };
    await passTime(2 * HOUR_SECONDS);
    const asOf = periodStart + 2 * HOUR_SECONDS;

    const stopIndexer = await startIndexer({ pointsSchedule: schedule });
    try {
      const answer = (await (
        await fetch(
          `http://127.0.0.1:${INDEXER_PORT}/v1/points/${schedule.chainId}/${earner.toLowerCase()}`
        )
      ).json()) as PointsAnswer;
      expect(answer.asOf).toBe(asOf);
      expect(answer.accounts).toHaveLength(1);
      const points = BigInt(answer.points);
      // The only provider earns the whole two hours' budget, less the units each credit rounds away.
      expect(points).toBeGreaterThan(7_199n * 10n ** 18n);
      expect(points).toBeLessThanOrEqual(7_200n * 10n ** 18n);
      const pointsText = unitsText(points, POINT_DECIMALS);

      await openConnected(page, `/vaults/${USD_PRIME.vault}`, earner);
      const block = page.getByTestId('app-menu').getByTestId('account-block');
      await expect(block.getByTestId('account-block-points')).toHaveText(`${pointsText} points`);

      await block.click();
      await expect(page).toHaveURL(/\/account$/);
      await expect(block.getByTestId('account-block-points')).toHaveText(`${pointsText} points`);
      await expect(page.getByTestId('account-points')).toHaveText(pointsText);
      await expect(page.getByTestId('account-points-as-of')).toHaveText(`as of ${hourText(asOf)}`);
      const row = page.getByTestId('account-points-row');
      await expect(row).toHaveCount(1);
      await expect(row.getByRole('term')).toContainText(ACTIVITY);
      await expect(row.getByRole('term')).toContainText(`pool ${shortAddress(poolId)}`);
      await expect(row.getByRole('definition')).toHaveText(pointsText);
      await expect(page.getByTestId('account-page')).not.toContainText('not served');

      // Intent: a refresh that fails keeps the last points standing, without a note that they did not load beside
      // them. Four failures are the read and its three retries, after which the query is
      // in error; a fifth is the next refresh, 30 seconds on, by when the page has drawn that error.
      let failedReads = 0;
      await page.route(
        (url) => url.port === String(INDEXER_PORT) && url.pathname.startsWith('/v1/points/'),
        (route) => {
          failedReads += 1;
          return route.fulfill({ status: 503, json: { error: 'unavailable' } });
        }
      );
      await expect.poll(() => failedReads, { timeout: 90_000 }).toBeGreaterThanOrEqual(5);
      await expect(page.getByTestId('account-points')).toHaveText(pointsText);
      await expect(block.getByTestId('account-block-points')).toHaveText(`${pointsText} points`);
      await expect(page.getByTestId('account-page')).not.toContainText('did not load');

      // On a phone the drawer carries the same block, points included.
      await page.setViewportSize(PHONE);
      await page.getByRole('button', { name: 'menu', exact: true }).click();
      await expect(block).toBeInViewport();
      await expect(block.getByTestId('account-block-points')).toHaveText(`${pointsText} points`);
    } finally {
      stopIndexer();
    }
  });
});
