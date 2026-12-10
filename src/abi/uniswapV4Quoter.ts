/**
 * Uniswap v4-periphery's V4Quoter, the entries this app calls: `quoteExactInputSingle` for one pool and
 * `quoteExactInput` along a path of pools. A quote is a swap the quoter runs and then reverts, so a failed quote
 * reverts too, its reason wrapped: `PoolNotInitialized()` for a pool never opened, `NotEnoughLiquidity(poolId)` for
 * one that cannot take the whole amount. The errors are listed so viem can unwrap them. Copied from v2-interface.
 */
export default [
  {
    inputs: [
      {
        components: [
          { internalType: 'Currency', name: 'exactCurrency', type: 'address' },
          {
            components: [
              { internalType: 'Currency', name: 'intermediateCurrency', type: 'address' },
              { internalType: 'uint24', name: 'fee', type: 'uint24' },
              { internalType: 'int24', name: 'tickSpacing', type: 'int24' },
              { internalType: 'contract IHooks', name: 'hooks', type: 'address' },
              { internalType: 'bytes', name: 'hookData', type: 'bytes' },
            ],
            internalType: 'struct PathKey[]',
            name: 'path',
            type: 'tuple[]',
          },
          { internalType: 'uint128', name: 'exactAmount', type: 'uint128' },
        ],
        internalType: 'struct IV4Quoter.QuoteExactParams',
        name: 'params',
        type: 'tuple',
      },
    ],
    name: 'quoteExactInput',
    outputs: [
      { internalType: 'uint256', name: 'amountOut', type: 'uint256' },
      { internalType: 'uint256', name: 'gasEstimate', type: 'uint256' },
    ],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [
      {
        components: [
          {
            components: [
              { internalType: 'Currency', name: 'currency0', type: 'address' },
              { internalType: 'Currency', name: 'currency1', type: 'address' },
              { internalType: 'uint24', name: 'fee', type: 'uint24' },
              { internalType: 'int24', name: 'tickSpacing', type: 'int24' },
              { internalType: 'contract IHooks', name: 'hooks', type: 'address' },
            ],
            internalType: 'struct PoolKey',
            name: 'poolKey',
            type: 'tuple',
          },
          { internalType: 'bool', name: 'zeroForOne', type: 'bool' },
          { internalType: 'uint128', name: 'exactAmount', type: 'uint128' },
          { internalType: 'bytes', name: 'hookData', type: 'bytes' },
        ],
        internalType: 'struct IV4Quoter.QuoteExactSingleParams',
        name: 'params',
        type: 'tuple',
      },
    ],
    name: 'quoteExactInputSingle',
    outputs: [
      { internalType: 'uint256', name: 'amountOut', type: 'uint256' },
      { internalType: 'uint256', name: 'gasEstimate', type: 'uint256' },
    ],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [
      {
        components: [
          {
            components: [
              { internalType: 'Currency', name: 'currency0', type: 'address' },
              { internalType: 'Currency', name: 'currency1', type: 'address' },
              { internalType: 'uint24', name: 'fee', type: 'uint24' },
              { internalType: 'int24', name: 'tickSpacing', type: 'int24' },
              { internalType: 'contract IHooks', name: 'hooks', type: 'address' },
            ],
            internalType: 'struct PoolKey',
            name: 'poolKey',
            type: 'tuple',
          },
          { internalType: 'bool', name: 'zeroForOne', type: 'bool' },
          { internalType: 'uint128', name: 'exactAmount', type: 'uint128' },
          { internalType: 'bytes', name: 'hookData', type: 'bytes' },
        ],
        internalType: 'struct IV4Quoter.QuoteExactSingleParams',
        name: 'params',
        type: 'tuple',
      },
    ],
    name: 'quoteExactOutputSingle',
    outputs: [
      { internalType: 'uint256', name: 'amountIn', type: 'uint256' },
      { internalType: 'uint256', name: 'gasEstimate', type: 'uint256' },
    ],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [{ internalType: 'bytes', name: 'data', type: 'bytes' }],
    name: 'unlockCallback',
    outputs: [{ internalType: 'bytes', name: '', type: 'bytes' }],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [],
    name: 'poolManager',
    outputs: [{ internalType: 'contract IPoolManager', name: '', type: 'address' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [{ internalType: 'bytes', name: 'revertData', type: 'bytes' }],
    name: 'UnexpectedRevertBytes',
    type: 'error',
  },
  {
    inputs: [{ internalType: 'PoolId', name: 'poolId', type: 'bytes32' }],
    name: 'NotEnoughLiquidity',
    type: 'error',
  },
  // Raised by the PoolManager inside a quote, and so only ever seen inside UnexpectedRevertBytes.
  { inputs: [], name: 'PoolNotInitialized', type: 'error' },
  {
    inputs: [
      { internalType: 'uint160', name: 'sqrtPriceCurrentX96', type: 'uint160' },
      { internalType: 'uint160', name: 'sqrtPriceLimitX96', type: 'uint160' },
    ],
    name: 'PriceLimitAlreadyExceeded',
    type: 'error',
  },
  // Raised by the PoolManager when a hook reverts, so also only ever seen inside UnexpectedRevertBytes.
  {
    inputs: [
      { internalType: 'address', name: 'target', type: 'address' },
      { internalType: 'bytes4', name: 'selector', type: 'bytes4' },
      { internalType: 'bytes', name: 'reason', type: 'bytes' },
      { internalType: 'bytes', name: 'details', type: 'bytes' },
    ],
    name: 'WrappedError',
    type: 'error',
  },
  { inputs: [], name: 'NotSelf', type: 'error' },
  { inputs: [], name: 'NotPoolManager', type: 'error' },
  { inputs: [], name: 'UnexpectedCallSuccess', type: 'error' },
] as const;
