import type { Page } from '@playwright/test';
import { type Address, encodeFunctionData, erc20Abi, hexToBigInt } from 'viem';

import { unitsText } from './accountFigures';
import { MainnetRecording } from './mainnetRecording';
import { expect, test } from './test';
import { openConnected } from './wallet';

/**
 * The wallet's balances on the DFiUSD form in the production bundle on Ethereum mainnet, answered from a recording of
 * what mainnet said at one block (`./mainnetRecording`).
 *
 * Intent: on the DFiUSD page, a wallet's balance shows as a number only when it has been read, and as a dash when it
 * could not be, so nobody takes a failed read for an empty wallet.
 *
 * One coin failing while the rest answer, and what the form then says about an amount, are in
 * `dfiusdBalances.dfiusd.spec.ts`, where buying and minting are on.
 *
 * Plain version: when the website cannot see your balance it shows a dash, not zero.
 */

/** A mainnet wallet that holds DFiUSD and a little USDC, and none of the other coins in the basket. */
const HOLDER = '0x1c59D18a929ec9Aa0A7e0B511F5aAF375A6754bA';
const DFIUSD: Address = '0xDF100b8ABd3cd41fC5cC1236AD7c6629A901AfBf';
/** The v1 basket, in the order the form lists it. */
const BASKET: { symbol: string; address: Address; decimals: number }[] = [
  { symbol: 'USDC', address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', decimals: 6 },
  { symbol: 'DAI', address: '0x6B175474E89094C44Da98b954EedeAC495271d0F', decimals: 18 },
  { symbol: 'USDS', address: '0xdC035D45d973E3EC169d2276DDab16f1e407384F', decimals: 18 },
  { symbol: 'USDT', address: '0xdAC17F958D2ee523a2206206994597C13D831ec7', decimals: 6 },
  { symbol: 'GHO', address: '0x40D16FC0246aD3160Ccc09B8D0D3A2cD28aE6C2f', decimals: 18 },
  { symbol: 'FDUSD', address: '0xc5f0f7b66764F6ec8C8Dff7BA683102295E16409', decimals: 18 },
  { symbol: 'frxUSD', address: '0xCAcd6fd266aF91b8AeD52aCCc382b4e165586E29', decimals: 18 },
];

type Shown = { dfiusd: string; basket: Record<string, string>; mintLimit: string };

const recordedBalances = (recording: MainnetRecording): Shown => {
  const balance = (coin: Address, decimals: number) =>
    unitsText(
      hexToBigInt(
        recording.answer(
          coin,
          encodeFunctionData({ abi: erc20Abi, functionName: 'balanceOf', args: [HOLDER] })
        )
      ),
      decimals
    );
  return {
    dfiusd: balance(DFIUSD, 18),
    basket: Object.fromEntries(
      BASKET.map(({ symbol, address, decimals }) => [symbol, balance(address, decimals)])
    ),
    // A mint takes some of every coin, and this wallet has no DAI.
    mintLimit: '0.00',
  };
};
const NOTHING_READ: Shown = {
  dfiusd: '-',
  basket: Object.fromEntries(BASKET.map(({ symbol }) => [symbol, '-'])),
  mintLimit: '-',
};

const swapScreen = (page: Page) => page.getByRole('region', { name: 'swap, mint and redeem' });
/** The line under the amount that fills it in when pressed: the balance, or the most the wallet can mint. */
const fillButton = (page: Page) =>
  swapScreen(page).getByRole('button', { name: /^(balance|you can mint up to) / });

/** Selling, buying, redeeming and minting in turn, from the side the page opens on and back to it. */
const expectOnEachSide = async (page: Page, { dfiusd, basket, mintLimit }: Shown) => {
  const screen = swapScreen(page);
  const flipSwap = screen.getByRole('button', {
    name: 'switch what you pay and what you receive',
  });
  await expect(fillButton(page)).toHaveText(`balance ${dfiusd} DFiUSD`);

  await flipSwap.click();
  await expect(fillButton(page)).toHaveText(`balance ${basket.USDC} USDC`);
  await expect(screen.getByRole('combobox', { name: 'pay with' }).getByRole('option')).toHaveText(
    BASKET.map(({ symbol }) => `${symbol} · ${basket[symbol]}`)
  );
  await flipSwap.click();

  await screen.getByRole('tab', { name: 'mint & redeem' }).click();
  await expect(fillButton(page)).toHaveText(`balance ${dfiusd} DFiUSD`);

  await screen.getByRole('button', { name: 'switch to mint' }).click();
  await expect(fillButton(page)).toHaveText(`you can mint up to ${mintLimit}`);
  for (const { symbol } of BASKET) {
    await expect(
      screen.getByText(`${symbol}balance ${basket[symbol]}`, { exact: true })
    ).toBeVisible();
  }
  await screen.getByRole('button', { name: 'switch to redeem' }).click();
  await screen.getByRole('tab', { name: 'swap' }).click();
};

test('each balance is the one Ethereum answered, and turns into a dash while it cannot be read', async ({
  page,
}) => {
  const recording = await MainnetRecording.open('dfiusdForm');
  await recording.serve(page);
  await openConnected(page, '/dfiusd', HOLDER);
  // While a new recording is made, it holds the balances only once the page has read them.
  await expect(fillButton(page)).toHaveText(/^balance \d/);
  await expectOnEachSide(page, recordedBalances(recording));

  const outsideRequests = /^https:/;
  await page.route(outsideRequests, (route) => route.abort());
  await expectOnEachSide(page, NOTHING_READ);

  await page.unroute(outsideRequests);
  await expectOnEachSide(page, recordedBalances(recording));
});

test('with Ethereum out of reach from the start, every balance is a dash until it answers', async ({
  page,
}) => {
  await openConnected(page, '/dfiusd', HOLDER);
  await expect(page.getByRole('complementary', { name: 'backing' })).toContainText(
    'COULD NOT BE READ'
  );

  await expectOnEachSide(page, NOTHING_READ);
  await expect(fillButton(page)).toBeDisabled();
  await expect(swapScreen(page).getByRole('button', { name: 'max' })).toBeDisabled();

  const recording = await MainnetRecording.open('dfiusdForm');
  await recording.serve(page);
  await expect(fillButton(page)).toHaveText(/^balance \d/);
  await expectOnEachSide(page, recordedBalances(recording));
});
