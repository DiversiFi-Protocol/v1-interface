import {
  type Address,
  decodeFunctionResult,
  encodeFunctionData,
  encodeFunctionResult,
  hexToBigInt,
  parseAbi,
} from 'viem';
import { mainnet } from 'viem/chains';

import { dollarsText, unitsText } from './accountFigures';
import { MainnetRecording } from './mainnetRecording';
import { expect, test } from './test';
import { openConnected } from './wallet';

/**
 * The account total of a wallet that holds coins outside DiversiFi, in the production bundle on Ethereum mainnet,
 * answered from a recording of what mainnet said at one block (`./mainnetRecording`).
 *
 * Intent: Stephen's words of 2026-12-19, that the total is the wallet's "total account value, including things that
 * are not diversified" (docs/decisions/2026-12-26-account-total-counts-coins-chainlink-prices.md), under the rules the
 * total had already: "at least" where a holding has no price, and a dash, never a smaller sum, where one did not read
 * (docs/decisions/2026-12-19-account-block-at-the-top-of-the-menu.md).
 *
 * The wallet is the Nouns DAO treasury, a public contract that holds ether, staked ether of four kinds, ENS and USDC.
 * What it should show is worked out here from the recorded balances and prices, by the coins and price feeds named
 * here, with integer arithmetic.
 *
 * Plain version: on the real website, a wallet with ETH and other coins sees all of them added up at today's prices.
 */
const WALLET = '0xb1a32FC9F9D8b2cf86C068Cae13108809547ef71';

const READS = parseAbi([
  'function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)',
  'function stEthPerToken() view returns (uint256)',
  'function balanceOf(address wallet) view returns (uint256)',
  'function getEthBalance(address wallet) view returns (uint256)',
]);
const LATEST_PRICE = encodeFunctionData({ abi: READS, functionName: 'latestRoundData' });

const WSTETH = '0x7f39C581F595B53c5cb19bD0b3f8dA6c935E2Ca0';
/** Chainlink's feeds on Ethereum mainnet, by the pair each one prices. */
const FEEDS = {
  ethInDollars: { address: '0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419', decimals: 8 },
  stethInDollars: { address: '0xCfE54B5cD566aB89272946F602D76Ea879CAb4a8', decimals: 8 },
  ensInDollars: { address: '0x5C00128d4d1c2F4f652C267d7bcdD7aC99C16E16', decimals: 8 },
  rethInEth: { address: '0x536218f9E9Eb48863970252233c8F271f554C2d0', decimals: 18 },
  methInEth: { address: '0x5b563107C8666d2142C216114228443B94152362', decimals: 18 },
} as const;

/** Enough decimals to hold every coin's worth whole, so the sum is exact before it is cut to the cent. */
const WORTH_DECIMALS = 60;

const feedPrice = (recording: MainnetRecording, { address }: { address: Address }) =>
  decodeFunctionResult({
    abi: READS,
    functionName: 'latestRoundData',
    data: recording.answer(address, LATEST_PRICE),
  })[1];

/** What the wallet holds by the recording, from the greatest worth to the least, each worth in `WORTH_DECIMALS`. */
const heldBy = (recording: MainnetRecording) => {
  const units = (coin: Address) =>
    hexToBigInt(
      recording.answer(
        coin,
        encodeFunctionData({ abi: READS, functionName: 'balanceOf', args: [WALLET] })
      )
    );
  const ether = hexToBigInt(
    recording.answer(
      mainnet.contracts.multicall3.address,
      encodeFunctionData({ abi: READS, functionName: 'getEthBalance', args: [WALLET] })
    )
  );
  const stethPerWsteth = hexToBigInt(
    recording.answer(WSTETH, encodeFunctionData({ abi: READS, functionName: 'stEthPerToken' }))
  );
  const { ethInDollars, stethInDollars, ensInDollars, rethInEth, methInEth } = FEEDS;
  const priced = (...feeds: { address: Address; decimals: number }[]) => ({
    price: feeds.reduce((price, feed) => price * feedPrice(recording, feed), 1n),
    decimals: feeds.reduce((sum, feed) => sum + feed.decimals, 0),
  });
  const held = (
    symbol: string,
    coin: { units: bigint; decimals: number },
    { price, decimals }: { price: bigint; decimals: number },
    pricedInEther = false
  ) => ({
    symbol,
    ...coin,
    pricedInEther,
    worth: coin.units * price * 10n ** BigInt(WORTH_DECIMALS - coin.decimals - decimals),
  });
  const stethPrice = priced(stethInDollars);
  return [
    held('ETH', { units: ether, decimals: 18 }, priced(ethInDollars), true),
    held(
      'WETH',
      { units: units('0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'), decimals: 18 },
      priced(ethInDollars),
      true
    ),
    held(
      'rETH',
      { units: units('0xae78736Cd615f374D3085123A210448E74Fc6393'), decimals: 18 },
      priced(rethInEth, ethInDollars),
      true
    ),
    held(
      'mETH',
      { units: units('0xd5F7838F5C461fefF7FE49ea5ebaF7728bB0ADfa'), decimals: 18 },
      priced(methInEth, ethInDollars),
      true
    ),
    held(
      'stETH',
      { units: units('0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84'), decimals: 18 },
      stethPrice
    ),
    held(
      'wstETH',
      { units: units(WSTETH), decimals: 18 },
      { price: stethPrice.price * stethPerWsteth, decimals: stethPrice.decimals + 18 }
    ),
    held(
      'ENS',
      { units: units('0xC18360217D8F7Ab5e7c516566761Ea12Ce7F9D72'), decimals: 18 },
      priced(ensInDollars)
    ),
    // A coin of DFiUSD's basket, counted at a dollar.
    held(
      'USDC',
      { units: units('0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'), decimals: 6 },
      { price: 1n, decimals: 0 }
    ),
  ].sort((first, second) => (first.worth > second.worth ? -1 : 1));
};

const totalOf = (holdings: { worth: bigint }[]) =>
  dollarsText(
    holdings.reduce((sum, { worth }) => sum + worth, 0n),
    WORTH_DECIMALS
  );

/** An amount of a coin as the app shows one: two decimals, or, under one, as many as show its first two digits. */
const amountText = (units: bigint, decimals: number) => {
  const zerosAfterThePoint = decimals - units.toString().length;
  return unitsText(units, decimals, Math.max(2, zerosAfterThePoint + 2));
};

test('a wallet with coins outside DiversiFi sees each at its Chainlink price, and all of them in the total', async ({
  page,
}) => {
  const recording = await MainnetRecording.open('nounsTreasury');
  await recording.serve(page);
  await openConnected(page, '/account', WALLET);
  const total = page.getByTestId('account-total');
  await expect(total).toContainText('$');

  const held = heldBy(recording);
  const rows = page.getByTestId('account-holding');
  await expect(rows).toHaveCount(held.length);
  for (const [place, { symbol, worth }] of held.entries()) {
    await expect(rows.nth(place)).toContainText(symbol);
    await expect(rows.nth(place).getByTestId('account-holding-value')).toHaveText(
      dollarsText(worth, WORTH_DECIMALS)
    );
  }
  await expect(total).toHaveText(totalOf(held));
  await expect(
    page.getByTestId('app-menu').getByTestId('account-block').getByTestId('account-block-total')
  ).toHaveText(totalOf(held));

  const whatIsCounted = page.getByTestId('account-total-info-text');
  await expect(whatIsCounted).toBeHidden();
  await page.getByRole('button', { name: 'what is counted' }).hover();
  await expect(whatIsCounted).toBeVisible();
  await expect(whatIsCounted).toContainText('Not counted: coins without a Chainlink price');
});

test('coins whose price is out of date show their amount, and the total without them reads "at least"', async ({
  page,
}) => {
  const recording = await MainnetRecording.open('nounsTreasury');
  // Chainlink updates ETH / USD at least every hour.
  const threeHoursOld = recording.blockTime - 3n * 3_600n;
  await recording.serve(page, {
    change: ({ target }, answer) => {
      if (answer == null || target.toLowerCase() !== FEEDS.ethInDollars.address.toLowerCase()) {
        return answer;
      }
      const [round, price] = decodeFunctionResult({
        abi: READS,
        functionName: 'latestRoundData',
        data: answer,
      });
      return encodeFunctionResult({
        abi: READS,
        functionName: 'latestRoundData',
        result: [round, price, threeHoursOld, threeHoursOld, round],
      });
    },
  });
  await openConnected(page, '/account', WALLET);
  const total = page.getByTestId('account-total');
  await expect(total).toContainText('$');

  const held = heldBy(recording);
  const stillPriced = held.filter(({ pricedInEther }) => !pricedInEther);
  await expect(total).toHaveText(`at least ${totalOf(stillPriced)}`);
  const valueOf = (symbol: string) =>
    page
      .getByTestId('account-holding')
      .filter({ has: page.getByText(symbol, { exact: true }) })
      .getByTestId('account-holding-value');
  for (const { symbol, units, decimals, pricedInEther, worth } of held) {
    await expect(valueOf(symbol)).toHaveText(
      pricedInEther
        ? `${amountText(units, decimals)} ${symbol}`
        : dollarsText(worth, WORTH_DECIMALS)
    );
  }
});

test('while the other coins cannot be read, the total is a dash and the list says they are missing', async ({
  page,
}) => {
  const recording = await MainnetRecording.open('nounsTreasury');
  await recording.serve(page, { refuse: FEEDS.ethInDollars.address });
  await openConnected(page, '/account', WALLET);

  const usdc = heldBy(recording).find(({ symbol }) => symbol === 'USDC')!;
  const rows = page.getByTestId('account-holding');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('USDC');
  await expect(rows.first().getByTestId('account-holding-value')).toHaveText(
    dollarsText(usdc.worth, WORTH_DECIMALS)
  );
  await expect(rows.last()).toContainText('Other coins');
  await expect(rows.last().getByTestId('account-holding-value')).toHaveText('-');
  await expect(page.getByTestId('account-total')).toHaveText('-');
  await expect(
    page.getByTestId('app-menu').getByTestId('account-block').getByTestId('account-block-total')
  ).toHaveText('-');
});
