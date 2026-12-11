/**
 * Uniswap v4-core's PoolManager, the one entry this app calls. Hand written: it is Uniswap's
 * contract, not one of the in-kind contracts `pnpm sync:abis` generates.
 *
 * The PoolManager has no getter for a pool's price or liquidity. `extsload` reads its storage
 * directly, which is how Uniswap's own `StateLibrary` reads them; `lib/sharePool.ts` says which
 * slots. Only the many-slot overload is listed, so the call is never ambiguous between the three.
 */
export const uniswapV4PoolManagerAbi = [
  {
    inputs: [{ internalType: 'bytes32[]', name: 'slots', type: 'bytes32[]' }],
    name: 'extsload',
    outputs: [{ internalType: 'bytes32[]', name: '', type: 'bytes32[]' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;
