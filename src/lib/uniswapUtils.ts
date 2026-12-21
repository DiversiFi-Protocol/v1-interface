import { Address, encodeAbiParameters, toHex, Chain } from 'viem';

import uniswapV4Quoter from '@/abi/uniswapV4Quoter';
import uniswapV4Router from '@/abi/uniswapV4Router';
import { UNISWAP_V4_QUOTER_ADDRESS, UNISWAP_V4_ROUTER_ADDRESS } from '@/constants/contracts';
import {
  PathKey,
  PoolKey,
  FEE_TO_TICK_SPACING,
  SingleQuoteCall,
  SingleSwapWrite,
  Commands,
  Actions,
  SwapFee,
} from '@/constants/uniswap';

function compareAddresses(a: Address, b: Address): number {
  const aBig = BigInt(a);
  const bBig = BigInt(b);
  return aBig < bBig ? -1 : aBig > bBig ? 1 : 0;
}

function getPoolKey({
  token0,
  token1,
  fee = 100,
}: {
  token0: Address;
  token1: Address;
  fee?: SwapFee;
}): PoolKey {
  let currency0: Address;
  let currency1: Address;
  if (compareAddresses(token0, token1) < 0) {
    currency0 = token0;
    currency1 = token1;
  } else if (compareAddresses(token0, token1) > 0) {
    currency0 = token1;
    currency1 = token0;
  } else {
    throw new Error('addresses must be different to get a valid poolKey');
  }

  return {
    currency0,
    currency1,
    fee,
    tickSpacing: FEE_TO_TICK_SPACING[fee],
    hooks: '0x0000000000000000000000000000000000000000',
  };
}

/*
  returns everything required to call useContractRead()
  the contract call will return two values: [expectedOutput, gasUsed]
*/
export function prepareQuoteExactInputSingle({
  inputToken,
  outputToken,
  exactInput,
  fee = 100,
}: {
  inputToken: Address;
  outputToken: Address;
  exactInput: bigint;
  fee?: SwapFee;
}): SingleQuoteCall {
  const poolKey = getPoolKey({ token0: inputToken, token1: outputToken, fee });
  const zeroForOne = compareAddresses(inputToken, outputToken) < 0;
  const singleQuoteArgs = [
    {
      poolKey,
      zeroForOne,
      exactAmount: exactInput,
      hookData: '0x',
    },
  ];

  return {
    address: UNISWAP_V4_QUOTER_ADDRESS,
    abi: uniswapV4Quoter,
    functionName: 'quoteExactInputSingle',
    args: singleQuoteArgs,
  };
}

export function prepareSwapExactInputSingle({
  caller,
  chain,
  inputToken,
  outputToken,
  exactInput,
  minimumOutput,
  deadline = BigInt(Math.floor(Date.now() / 1000)) + 1200n, // 100 blocks
  fee = 100,
}: {
  caller: Address;
  chain: Chain;
  inputToken: Address;
  outputToken: Address;
  exactInput: bigint;
  minimumOutput: bigint;
  deadline?: bigint;
  fee?: SwapFee;
}): SingleSwapWrite {
  if (minimumOutput == 0n) {
    throw new Error('minimum swap output cannot be zero');
  }
  const poolKey = getPoolKey({ token0: inputToken, token1: outputToken, fee });
  const zeroForOne = compareAddresses(inputToken, outputToken) < 0;

  // 1. commands = abi.encodePacked(uint8(Commands.V4_SWAP))
  const commands = new Uint8Array([Commands.V4_SWAP]);

  // 2. actions = abi.encodePacked(…)
  const actions = new Uint8Array([
    Actions.SWAP_EXACT_IN_SINGLE,
    Actions.SETTLE_ALL,
    Actions.TAKE_ALL,
  ]);

  // 3. params[0]: ExactInputSingleParams encoded
  const exactInParams = encodeAbiParameters(
    [
      {
        type: 'tuple',
        components: [
          {
            name: 'poolKey',
            type: 'tuple',
            components: [
              { name: 'currency0', type: 'address' },
              { name: 'currency1', type: 'address' },
              { name: 'fee', type: 'uint24' },
              { name: 'tickSpacing', type: 'int24' },
              { name: 'hooks', type: 'address' },
            ],
          },
          { name: 'zeroForOne', type: 'bool' },
          { name: 'amountIn', type: 'uint128' },
          { name: 'amountOutMinimum', type: 'uint128' },
          { name: 'hookData', type: 'bytes' },
        ],
      },
    ],
    [
      {
        poolKey,
        zeroForOne,
        amountIn: exactInput,
        amountOutMinimum: minimumOutput,
        hookData: '0x',
      },
    ]
  );

  // 4. params[1] = encode(inputToken, amountIn)
  const param1 = encodeAbiParameters(
    [{ type: 'address' }, { type: 'uint128' }],
    [inputToken, exactInput]
  );

  // 5. params[2] = encode(outputToken, minAmountOut)
  const param2 = encodeAbiParameters(
    [{ type: 'address' }, { type: 'uint128' }],
    [outputToken, minimumOutput]
  );

  // 6. inputs = [abi.encode(actions, params)]
  const params = [exactInParams, param1, param2];
  const actionParams = encodeAbiParameters(
    [
      { type: 'bytes' }, // packed actions
      { type: 'bytes[]' }, // list of params (must be raw bytes, not encoded again)
    ],
    [toHex(actions), params]
  );

  return {
    address: UNISWAP_V4_ROUTER_ADDRESS,
    abi: uniswapV4Router,
    functionName: 'execute',
    args: [toHex(commands), [actionParams], deadline],
    account: caller,
    chain,
  };
}

/** How long after it is sent, in chain time, a swap may still be filled: 20 minutes. */
export const SWAP_DEADLINE_SECONDS = 1200n;

/**
 * How long a Permit2 approval for the Universal Router lasts on a network with recorded pools, counted from the
 * chain's clock: 30 days, as v2-interface and Uniswap's own interface grant them.
 */
export const PERMIT2_APPROVAL_LIFETIME_SECONDS = 30n * 24n * 60n * 60n;

type ChainClock = {
  getBlock: (parameters: {
    blockTag: 'pending' | 'latest';
  }) => Promise<{ timestamp?: bigint | null }>;
};

/**
 * The chain's own time, in seconds, as the next block will carry it. Ported from v2-interface.
 *
 * A deadline or an approval lifetime is compared against `block.timestamp`, so it is counted in chain time, not the
 * browser's. The two differ on a local chain: one loaded from a saved state, or warped forward, runs days away from
 * the computer's clock. The pending block comes first, because a chain that mines only when a transaction arrives
 * keeps its latest block stamped with when it was mined, however long ago; the later of the two is taken, because
 * not every node serves the pending block.
 *
 * Plain version: an expiry date has to be written in the chain's calendar, because the chain is what reads it.
 */
export async function chainTimeNow(client: ChainClock): Promise<bigint> {
  const [pendingBlock, latestBlock] = await Promise.all([
    client.getBlock({ blockTag: 'pending' }).catch(() => undefined),
    client.getBlock({ blockTag: 'latest' }),
  ]);
  const pendingTimestamp = pendingBlock?.timestamp;
  const latestTimestamp = latestBlock.timestamp;
  const chainNow =
    pendingTimestamp != null && (latestTimestamp == null || pendingTimestamp > latestTimestamp)
      ? pendingTimestamp
      : latestTimestamp;
  if (chainNow == null) {
    throw new Error('The chain did not say what time it is, so nothing that expires can be sent.');
  }
  return chainNow;
}

/** When a swap, mint or redeem sent now stops being fillable: 20 minutes of chain time from now. */
export async function deadlineFromChainTime(client: ChainClock): Promise<bigint> {
  return (await chainTimeNow(client)) + SWAP_DEADLINE_SECONDS;
}

const sameAddress = (a: Address, b: Address) => a.toLowerCase() === b.toLowerCase();
const joins = (pool: PoolKey, a: Address, b: Address) =>
  (sameAddress(pool.currency0, a) && sameAddress(pool.currency1, b)) ||
  (sameAddress(pool.currency0, b) && sameAddress(pool.currency1, a));
const otherSide = (pool: PoolKey, token: Address): Address | undefined =>
  sameAddress(pool.currency0, token)
    ? pool.currency1
    : sameAddress(pool.currency1, token)
      ? pool.currency0
      : undefined;

/** A swap route: the pools it passes through, in order, and the currency each one hands on. */
export type SwapRoute = { hops: { pool: PoolKey; currencyOut: Address }[] };

/**
 * The route a swap of `inputToken` for `outputToken` takes through the recorded pools: the pair's own pool when one
 * is recorded, otherwise two pools through a currency both ends have a recorded pool with (on the local chain, mUSDC,
 * which every other coin and DFiUSD trade against), or undefined when no recorded route joins them. Only recorded
 * pools are used, never one found on chain: anyone can open a pool at any price.
 *
 * Plain version: on the test chain DFiUSD only trades against mUSDC, so swapping another coin for DFiUSD goes
 * through mUSDC on the way, in one transaction.
 */
export function recordedSwapRoute(
  inputToken: Address,
  outputToken: Address,
  pools: readonly PoolKey[]
): SwapRoute | undefined {
  const direct = pools.find((pool) => joins(pool, inputToken, outputToken));
  if (direct) return { hops: [{ pool: direct, currencyOut: outputToken }] };
  for (const first of pools) {
    const middle = otherSide(first, inputToken);
    if (middle == null || sameAddress(middle, outputToken)) continue;
    const second = pools.find((pool) => joins(pool, middle, outputToken));
    if (second) {
      return {
        hops: [
          { pool: first, currencyOut: middle },
          { pool: second, currencyOut: outputToken },
        ],
      };
    }
  }
  return undefined;
}

/** A route's total pool fee, in percent: 0.01 for one 0.01% pool, 0.02 for two. */
export const routeFeePercent = (route: SwapRoute) =>
  route.hops.reduce((sum, { pool }) => sum + pool.fee, 0) / 10_000;

const pathOf = (route: SwapRoute): PathKey[] =>
  route.hops.map(({ pool, currencyOut }) => ({
    intermediateCurrency: currencyOut,
    fee: pool.fee,
    tickSpacing: pool.tickSpacing,
    hooks: pool.hooks,
    hookData: '0x',
  }));

/** The quoter read for selling exactly `exactInput` of `inputToken` along `route`; it returns `[amountOut, gas]`. */
export function prepareQuoteAlongRoute({
  inputToken,
  exactInput,
  route,
}: {
  inputToken: Address;
  exactInput: bigint;
  route: SwapRoute;
}) {
  if (route.hops.length === 1) {
    const { pool } = route.hops[0];
    return {
      address: UNISWAP_V4_QUOTER_ADDRESS,
      abi: uniswapV4Quoter,
      functionName: 'quoteExactInputSingle',
      args: [
        {
          poolKey: pool,
          zeroForOne: sameAddress(pool.currency0, inputToken),
          exactAmount: exactInput,
          hookData: '0x',
        },
      ],
    } as const;
  }
  return {
    address: UNISWAP_V4_QUOTER_ADDRESS,
    abi: uniswapV4Quoter,
    functionName: 'quoteExactInput',
    args: [{ exactCurrency: inputToken, path: pathOf(route), exactAmount: exactInput }],
  } as const;
}

/**
 * The Universal Router call that sells exactly `exactInput` of `inputToken` along `route` for at least
 * `minimumOutput` of its last currency: one `V4_SWAP` command whose actions are the swap (`SWAP_EXACT_IN_SINGLE` for
 * one pool, `SWAP_EXACT_IN` along the path for more), then `SETTLE_ALL` (pay the input through Permit2) and `TAKE_ALL`
 * (collect the output, refused below the minimum). The minimum binds the whole route, so the currency in between
 * needs none of its own. Ported from v2-interface's `prepareSwapExactInput`.
 */
export function prepareSwapAlongRoute({
  caller,
  chain,
  inputToken,
  exactInput,
  minimumOutput,
  deadline,
  route,
}: {
  caller: Address;
  chain: Chain;
  inputToken: Address;
  exactInput: bigint;
  minimumOutput: bigint;
  /** In chain time, not the browser's: see `chainTimeNow`. */
  deadline: bigint;
  route: SwapRoute;
}): SingleSwapWrite {
  if (minimumOutput == 0n) {
    throw new Error('minimum swap output cannot be zero');
  }
  const outputToken = route.hops[route.hops.length - 1].currencyOut;
  const swapParams =
    route.hops.length === 1
      ? encodeAbiParameters(
          [
            {
              type: 'tuple',
              components: [
                {
                  name: 'poolKey',
                  type: 'tuple',
                  components: [
                    { name: 'currency0', type: 'address' },
                    { name: 'currency1', type: 'address' },
                    { name: 'fee', type: 'uint24' },
                    { name: 'tickSpacing', type: 'int24' },
                    { name: 'hooks', type: 'address' },
                  ],
                },
                { name: 'zeroForOne', type: 'bool' },
                { name: 'amountIn', type: 'uint128' },
                { name: 'amountOutMinimum', type: 'uint128' },
                { name: 'hookData', type: 'bytes' },
              ],
            },
          ],
          [
            {
              poolKey: route.hops[0].pool,
              zeroForOne: sameAddress(route.hops[0].pool.currency0, inputToken),
              amountIn: exactInput,
              amountOutMinimum: minimumOutput,
              hookData: '0x',
            },
          ]
        )
      : encodeAbiParameters(
          [
            {
              type: 'tuple',
              components: [
                { name: 'currencyIn', type: 'address' },
                {
                  name: 'path',
                  type: 'tuple[]',
                  components: [
                    { name: 'intermediateCurrency', type: 'address' },
                    { name: 'fee', type: 'uint24' },
                    { name: 'tickSpacing', type: 'int24' },
                    { name: 'hooks', type: 'address' },
                    { name: 'hookData', type: 'bytes' },
                  ],
                },
                { name: 'amountIn', type: 'uint128' },
                { name: 'amountOutMinimum', type: 'uint128' },
              ],
            },
          ],
          [
            {
              currencyIn: inputToken,
              path: pathOf(route),
              amountIn: exactInput,
              amountOutMinimum: minimumOutput,
            },
          ]
        );
  const actions = new Uint8Array([
    route.hops.length === 1 ? Actions.SWAP_EXACT_IN_SINGLE : Actions.SWAP_EXACT_IN,
    Actions.SETTLE_ALL,
    Actions.TAKE_ALL,
  ]);
  const settleParams = encodeAbiParameters(
    [{ type: 'address' }, { type: 'uint128' }],
    [inputToken, exactInput]
  );
  const takeParams = encodeAbiParameters(
    [{ type: 'address' }, { type: 'uint128' }],
    [outputToken, minimumOutput]
  );
  const actionParams = encodeAbiParameters(
    [{ type: 'bytes' }, { type: 'bytes[]' }],
    [toHex(actions), [swapParams, settleParams, takeParams]]
  );

  return {
    address: UNISWAP_V4_ROUTER_ADDRESS,
    abi: uniswapV4Router,
    functionName: 'execute',
    args: [toHex(new Uint8Array([Commands.V4_SWAP])), [actionParams], deadline],
    account: caller,
    chain,
  };
}
