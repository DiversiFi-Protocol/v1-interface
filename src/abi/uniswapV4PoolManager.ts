/**
 * Uniswap v4-core's PoolManager, the one entry this app calls, written by hand.
 *
 * The PoolManager has no getter for a pool's price or liquidity. `extsload` reads its storage
 * directly, which is how Uniswap's own `StateLibrary` reads them; `priceSlot` in
 * `hooks/ReserveManager/useDfiusdTrust.ts` says which slot. Only the
 * many-slot overload is listed, so the call is never ambiguous between the three.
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
