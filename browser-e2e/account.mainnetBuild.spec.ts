import { type Address, encodeFunctionData, erc20Abi, hexToBigInt, parseAbi } from 'viem';
import { mainnet } from 'viem/chains';

import { dollarsText } from './accountFigures';
import { expectNotes, serviceBehind, watchNotes } from './failedReads';
import { MainnetRecording } from './mainnetRecording';
import { expect, test } from './test';
import { openConnected } from './wallet';

/**
 * The wallet's total and points in the production bundle, built in the mainnet mode as `pnpm build` builds it for
 * app.diversifi.tech (playwright.config.ts).
 *
 * Intent: Stephen's words of 2026-12-27, that the total counts "only things on our platform", the index tokens and the
 * vault positions, and nothing else in the wallet
 * (docs/decisions/2026-12-27-account-total-counts-only-diversifi-products.md).
 *
 * Intent: the app's mainnet build reads a wallet's points in the Ethereum mainnet campaigns from the live indexer at
 * dfi-indexer.bravolabs.xyz.
 *
 * Intent: a note that something did not load stays up until a read answers, rather than going each time the page asks
 * again.
 *
 * Every other outside request is refused (`./test`). The live indexer's answer is a recording: what it served for this
 * wallet on 2026-12-20, one of the three that earned points. What Ethereum answers about the wallet with coins is a
 * recording too (`./mainnetRecording`).
 *
 * Plain version: on the real website, ETH and USDC in a wallet do not change its total, and a wallet that earned points
 * sees them beside its account and on its account page.
 */
/** A mainnet wallet that holds DFiUSD beside ether and USDC, and no USD Prime. */
const DFIUSD_HOLDER: Address = '0x1c59D18a929ec9Aa0A7e0B511F5aAF375A6754bA';
const DFIUSD: Address = '0xDF100b8ABd3cd41fC5cC1236AD7c6629A901AfBf';
const USDC: Address = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';
const holderBalance = encodeFunctionData({
  abi: erc20Abi,
  functionName: 'balanceOf',
  args: [DFIUSD_HOLDER],
});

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

test('ether and USDC in the wallet do not change the total, which is its DFiUSD', async ({
  page,
}) => {
  const recording = await MainnetRecording.open('dfiusdHolder');
  await recording.serve(page);
  await openConnected(page, '/account', DFIUSD_HOLDER);
  const total = page.getByTestId('account-total');
  await expect(total).toContainText('$');

  const ether = await recording.ask(
    mainnet.contracts.multicall3.address,
    encodeFunctionData({
      abi: parseAbi(['function getEthBalance(address account) view returns (uint256 balance)']),
      functionName: 'getEthBalance',
      args: [DFIUSD_HOLDER],
    })
  );
  expect(hexToBigInt(ether)).toBeGreaterThan(0n);
  expect(hexToBigInt(await recording.ask(USDC, holderBalance))).toBeGreaterThan(0n);
  const dfiUsd = dollarsText(hexToBigInt(recording.answer(DFIUSD, holderBalance)), 18);
  await expect(total).toHaveText(dfiUsd);
  await expect(
    page.getByTestId('app-menu').getByTestId('account-block').getByTestId('account-block-total')
  ).toHaveText(dfiUsd);
  const holding = page.getByTestId('account-holding');
  await expect(holding).toHaveCount(1);
  await expect(holding).toHaveAttribute('data-holding', 'dfiusd');
});

test('the icon beside the total says what it counts', async ({ page }) => {
  const recording = await MainnetRecording.open('dfiusdHolder');
  await recording.serve(page);
  await openConnected(page, '/account', DFIUSD_HOLDER);

  const whatIsCounted = page.getByTestId('account-total-info-text');
  await expect(whatIsCounted).toBeHidden();
  await page.getByRole('button', { name: 'what is counted' }).hover();
  await expect(whatIsCounted).toBeVisible();
  await expect(whatIsCounted).toHaveText('Counts your DFiUSD and your vault positions.');
});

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
