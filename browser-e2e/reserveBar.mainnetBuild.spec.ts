import type { Page } from '@playwright/test';
import {
  type Address,
  type Hex,
  decodeFunctionData,
  encodeAbiParameters,
  encodeFunctionResult,
  getAbiItem,
  isAddressEqual,
  multicall3Abi,
  parseAbi,
} from 'viem';

import { expect, test } from './test';

/*
 * The names and percentages under the backing bar on the DFiUSD page, in the Ethereum build, whose basket of seven
 * coins gives them the least room. Intent: every coin's name and percentage can be read at desktop and phone widths,
 * each percentage in its coin name's font size, and none of them touches another or a mark.
 *
 * Every other outside request is refused (`./test`). The v1 pool's answer is a stand-in: the shares its basket held on
 * 2026-12-26, which are its targets, and shares moved off target the way swaps move them.
 */
const POOL: Address = '0x8978F3A0227453Dd0821bC8A85e4bEF96DAF8327';
const poolAbi = parseAbi([
  'function getTotalReservesScaled() view returns (uint256)',
  'function getSpecificReservesScaled(address) view returns (uint256)',
  'function getAssetParams(address) view returns ((address assetAddress, uint88 targetAllocation, uint8 decimals))',
]);

type Basket = { coin: string; address: Address; share: number }[];
const ON_TARGET: Basket = [
  { coin: 'USDC', address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', share: 30 },
  { coin: 'DAI', address: '0x6B175474E89094C44Da98b954EedeAC495271d0F', share: 15 },
  { coin: 'USDS', address: '0xdC035D45d973E3EC169d2276DDab16f1e407384F', share: 15 },
  { coin: 'USDT', address: '0xdAC17F958D2ee523a2206206994597C13D831ec7', share: 10 },
  { coin: 'GHO', address: '0x40D16FC0246aD3160Ccc09B8D0D3A2cD28aE6C2f', share: 10 },
  { coin: 'FDUSD', address: '0xc5f0f7b66764F6ec8C8Dff7BA683102295E16409', share: 10 },
  { coin: 'frxUSD', address: '0xCAcd6fd266aF91b8AeD52aCCc382b4e165586E29', share: 10 },
];
const SHARES_AFTER_SWAPS = [33.1, 17.4, 14.2, 12.6, 5.4, 8.1, 9.2];
const OFF_TARGET: Basket = ON_TARGET.map((held, i) => ({ ...held, share: SHARES_AFTER_SWAPS[i] }));

/** Answers the page's Ethereum reads of the pool from `basket`, and fails every other call. */
async function answerPoolReads(page: Page, basket: Basket) {
  const shareOf = (coins: Basket, address: Address) =>
    coins.find((held) => isAddressEqual(held.address, address))!.share;
  const answer = (to: Address, data: Hex): Hex => {
    if (!isAddressEqual(to, POOL)) {
      const { args } = decodeFunctionData({ abi: multicall3Abi, data });
      const result = args[0].map(({ target, callData }) => {
        try {
          return { success: true, returnData: answer(target, callData) };
        } catch {
          return { success: false, returnData: '0x' as const };
        }
      });
      const { outputs } = getAbiItem({ abi: multicall3Abi, name: 'aggregate3' });
      return encodeAbiParameters(outputs, [result]);
    }
    const { functionName, args } = decodeFunctionData({ abi: poolAbi, data });
    const dollars = (amount: number) => BigInt(Math.round(amount * 1000)) * 10n ** 18n;
    if (functionName === 'getTotalReservesScaled') {
      return encodeFunctionResult({ abi: poolAbi, functionName, result: dollars(100) });
    }
    if (functionName === 'getSpecificReservesScaled') {
      const result = dollars(shareOf(basket, args[0]));
      return encodeFunctionResult({ abi: poolAbi, functionName, result });
    }
    const targetAllocation = (BigInt(shareOf(ON_TARGET, args[0])) * 2n ** 88n) / 100n;
    const result = { assetAddress: args[0], targetAllocation, decimals: 18 };
    return encodeFunctionResult({ abi: poolAbi, functionName, result });
  };
  await page.route(/^https:\/\/eth-mainnet\.g\.alchemy\.com\//, async (route) => {
    const { id, method, params } = route.request().postDataJSON();
    try {
      if (method !== 'eth_call') throw new Error(`${method} has no stand-in`);
      const result = answer(params[0].to, params[0].data);
      await route.fulfill({ json: { jsonrpc: '2.0', id, result } });
    } catch (error) {
      await route.fulfill({
        json: { jsonrpc: '2.0', id, error: { code: 3, message: String(error) } },
      });
    }
  });
}

/** What is drawn under the bar: each text by the box of its letters, and each mark. */
const drawnUnderTheBar = (page: Page) =>
  page.getByTestId('reserve-bar-labels').evaluate((labels) =>
    [...labels.querySelectorAll('*')]
      .filter((element) => element.childElementCount === 0)
      .map((element) => {
        const letters = document.createRange();
        letters.selectNodeContents(element);
        const text = element.textContent ?? '';
        const { left, right, top, bottom } = (
          text === '' ? element : letters
        ).getBoundingClientRect();
        return { text, fontSize: getComputedStyle(element).fontSize, left, right, top, bottom };
      })
  );

const CASES = [
  { screen: 'a desktop', width: 1440, height: 1000, state: 'balanced', basket: ON_TARGET },
  { screen: 'a desktop', width: 1440, height: 1000, state: 'off target', basket: OFF_TARGET },
  // The narrowest screen with the side menu: the panel is wide there and its labels fit in one row.
  { screen: 'a small laptop', width: 1024, height: 768, state: 'balanced', basket: ON_TARGET },
  { screen: 'a phone', width: 390, height: 844, state: 'balanced', basket: ON_TARGET },
  { screen: 'a phone', width: 390, height: 844, state: 'off target', basket: OFF_TARGET },
  { screen: 'the narrowest phone', width: 320, height: 640, state: 'balanced', basket: ON_TARGET },
];

for (const { screen, width, height, state, basket } of CASES) {
  test(`on ${screen} the names and percentages of a basket that is ${state} are clear of each other and the marks`, async ({
    page,
  }) => {
    // The percentages count up as the bar appears; with less motion they show at once.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height });
    await answerPoolReads(page, basket);
    await page.goto('/dfiusd');
    const panel = page.getByRole('complementary', { name: 'backing' });
    await panel.scrollIntoViewIfNeeded();
    await expect(panel.getByText(state)).toBeVisible();
    await expect(page.getByTestId('reserve-bar-labels')).toHaveText(
      basket.map(({ coin, share }) => `${coin}${share.toFixed(1)}%`).join('')
    );
    // Letters take other widths until the page's own font has loaded.
    await page.evaluate(() => document.fonts.ready.then(() => undefined));

    const drawn = await drawnUnderTheBar(page);
    const texts = drawn.filter(({ text }) => text !== '');
    const marks = drawn.filter(({ text }) => text === '');
    expect(marks).toHaveLength(basket.length);
    expect(texts.map(({ text }) => text)).toEqual(
      basket.flatMap(({ coin, share }) => [coin, `${share.toFixed(1)}%`])
    );
    for (let coin = 0; coin < basket.length; coin++) {
      const [name, percentage] = texts.slice(coin * 2);
      expect(percentage.fontSize, `${name.text}'s percentage`).toBe(name.fontSize);
    }

    const room = 2;
    const touching = texts.flatMap((text, i) =>
      [...texts.slice(i + 1), ...marks]
        .filter(
          (other) =>
            text.left < other.right + room &&
            other.left < text.right + room &&
            text.top < other.bottom &&
            other.top < text.bottom
        )
        .map((other) => `${text.text} and ${other.text || 'a mark'}`)
    );
    expect(touching).toEqual([]);

    const panelBox = (await panel.boundingBox())!;
    for (const { text, left, right } of texts) {
      expect(left, `${text}'s left end`).toBeGreaterThanOrEqual(panelBox.x);
      expect(right, `${text}'s right end`).toBeLessThanOrEqual(panelBox.x + panelBox.width);
    }
  });
}
