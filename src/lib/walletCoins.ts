import BigNumber from 'bignumber.js';
import {
  type Address,
  type ContractFunctionParameters,
  erc20Abi,
  parseAbi,
  type PublicClient,
} from 'viem';

import type { PriceFactor, WalletCoin } from '@/constants/walletCoins';

const FEED_ABI = parseAbi([
  'function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)',
]);
const REDEMPTION_ABI = parseAbi([
  'function convertToAssets(uint256 shares) view returns (uint256)',
  'function stEthPerToken() view returns (uint256)',
]);
const MULTICALL_ABI = parseAbi([
  'function getEthBalance(address wallet) view returns (uint256)',
  'function getCurrentBlockTimestamp() view returns (uint256)',
]);

const REDEMPTION_DECIMALS = 18;
const ONE_WHOLE_COIN = 10n ** BigInt(REDEMPTION_DECIMALS);

/** A feed's update is sent when its heartbeat ends and then has to be mined, so it may land a little late. */
const LATE_UPDATE_GRACE_SECONDS = 3_600;

/**
 * What a wallet has of one listed coin. `units` is undefined where its balance did not read. `dollars` is its worth,
 * null where the wallet has some and the chain gave no current price, and undefined where the balance did not read.
 */
export type WalletCoinBalance = {
  coin: WalletCoin;
  units: bigint | undefined;
  dollars: BigNumber | null | undefined;
};

type Answer = { status: 'success'; result: unknown } | { status: 'failure'; error: Error };

const readOf = (factor: PriceFactor) => {
  if (factor.kind === 'feed') {
    return { address: factor.address, abi: FEED_ABI, functionName: 'latestRoundData' } as const;
  }
  return factor.functionName === 'convertToAssets'
    ? ({
        address: factor.address,
        abi: REDEMPTION_ABI,
        functionName: 'convertToAssets',
        args: [ONE_WHOLE_COIN],
      } as const)
    : ({ address: factor.address, abi: REDEMPTION_ABI, functionName: 'stEthPerToken' } as const);
};

/** A factor's number, or null where there is none to use: a read that failed, a feed at zero or below, or an old one. */
const factorValue = (factor: PriceFactor, answer: Answer, blockTime: number) => {
  if (answer.status === 'failure') return null;
  if (factor.kind === 'redemption') {
    return new BigNumber((answer.result as bigint).toString()).shiftedBy(-REDEMPTION_DECIMALS);
  }
  const [, price, , updatedAt] = answer.result as readonly [bigint, bigint, bigint, bigint, bigint];
  const oldestUsed = blockTime - factor.heartbeatHours * 3_600 - LATE_UPDATE_GRACE_SECONDS;
  return price > 0n && Number(updatedAt) >= oldestUsed
    ? new BigNumber(price.toString()).shiftedBy(-factor.decimals)
    : null;
};

/**
 * What `wallet` has of each of `coins`, priced: every balance and every price in one call, so they are of one block.
 *
 * Plain version: asks the blockchain, in one question, how much of each known coin a wallet has and what each is worth
 * now.
 */
export async function readWalletCoins(
  client: PublicClient,
  coins: readonly WalletCoin[],
  wallet: Address
): Promise<WalletCoinBalance[]> {
  const multicall = client.chain?.contracts?.multicall3?.address;
  if (multicall == null) throw new Error('This network has no Multicall3 to read the coins with.');
  // Coins share feeds (ETH / USD prices every ether-quoted one), and each is read once.
  const factors = [...new Set(coins.flatMap((coin) => coin.price))];
  const reads: ContractFunctionParameters[] = [
    { address: multicall, abi: MULTICALL_ABI, functionName: 'getCurrentBlockTimestamp' },
    ...coins.map((coin) =>
      coin.address == null
        ? { address: multicall, abi: MULTICALL_ABI, functionName: 'getEthBalance', args: [wallet] }
        : { address: coin.address, abi: erc20Abi, functionName: 'balanceOf', args: [wallet] }
    ),
    ...factors.map(readOf),
  ];
  // A batch size of 0 keeps the reads in one call; viem otherwise splits them into calls of 1,024 bytes.
  const [blockTime, ...answers] = (await client.multicall({
    contracts: reads,
    batchSize: 0,
  })) as Answer[];
  // viem reports a request that failed whole as every read in it failing.
  if (blockTime.status === 'failure') throw blockTime.error;

  const values = new Map(
    factors.map((factor, index) => [
      factor,
      factorValue(factor, answers[coins.length + index], Number(blockTime.result as bigint)),
    ])
  );
  const priceOf = (coin: WalletCoin) =>
    coin.price.reduce<BigNumber | null>((price, factor) => {
      const value = values.get(factor);
      return price == null || value == null ? null : price.times(value);
    }, new BigNumber(1));

  return coins.map((coin, index) => {
    const balance = answers[index];
    if (balance.status === 'failure') return { coin, units: undefined, dollars: undefined };
    const units = balance.result as bigint;
    if (units === 0n) return { coin, units, dollars: new BigNumber(0) };
    const price = priceOf(coin);
    return {
      coin,
      units,
      dollars: price && new BigNumber(units.toString()).shiftedBy(-coin.decimals).times(price),
    };
  });
}
