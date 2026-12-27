import { useQuery } from '@tanstack/react-query';
import {
  type Address,
  encodeAbiParameters,
  erc20Abi,
  type Hex,
  hexToBigInt,
  keccak256,
} from 'viem';
import { usePublicClient } from 'wagmi';

import { reserveManagerAbi } from '@/abi/reserveManager';
import { uniswapV4PoolManagerAbi } from '@/abi/uniswapV4PoolManager';
import uniswapV4Quoter from '@/abi/uniswapV4Quoter';
import { chain } from '@/constants/chain';
import {
  DFIUSD_PRICE_POOL,
  RESERVE_MANAGER_ADDRESS,
  RESERVE_MANAGER_IS_V2,
  SWAP_VENUE_AVAILABLE,
  UNISWAP_V4_QUOTER_ADDRESS,
} from '@/constants/contracts';
import { POLL_INTERVAL_MS } from '@/constants/polling';
import { INDEX_TOKEN } from '@/constants/tokens';
import type { PoolKey } from '@/constants/uniswap';

import { steadyRead } from '@/hooks/steadyRead';

export type DfiusdMarketPrice =
  /** No pool to read on this network: no swap hub recorded, or no Uniswap periphery. */
  | { kind: 'no-pool' }
  /** The pool's reads did not answer. */
  | { kind: 'unread' }
  /** The pool at the recorded key was never opened. */
  | { kind: 'not-open'; quoteSymbol: string }
  | {
      kind: 'price';
      /** One DFiUSD in the quote coin at the pool's price now, before its fee. */
      price: number;
      quoteSymbol: string;
    };

export type DfiusdTrust = {
  /** `getIsMintEnabled()`: false when the maintainer has switched minting off. */
  mintEnabled: boolean;
  /** Whether the reserves sit at or above the reserve manager's ceiling, which refuses every mint. */
  atCeiling: boolean;
  market: DfiusdMarketPrice;
};

const Q192 = 2 ** 192;

/** Uniswap's `StateLibrary.POOLS_SLOT`: the storage slot of the PoolManager's pools. */
const POOLS_SLOT = 6n;

/**
 * Where the PoolManager keeps a pool's price (`slot0`). It has no getter for it, so it is read from storage as
 * Uniswap's own `StateLibrary` does: `keccak256(poolId, POOLS_SLOT)`, with `poolId` the hash of the pool key.
 */
const priceSlot = (pool: PoolKey): Hex => {
  const poolId = keccak256(
    encodeAbiParameters(
      [
        { type: 'address' },
        { type: 'address' },
        { type: 'uint24' },
        { type: 'int24' },
        { type: 'address' },
      ],
      [pool.currency0, pool.currency1, pool.fee, pool.tickSpacing, pool.hooks]
    )
  );
  return keccak256(
    encodeAbiParameters([{ type: 'bytes32' }, { type: 'uint256' }], [poolId, POOLS_SLOT])
  );
};

/**
 * What the DFiUSD trust strip shows beside the collateralization, read now:
 *
 * - whether minting is open: the maintainer's mint switch (`getIsMintEnabled`) and whether the
 *   reserves are at the ceiling (`getTotalReservesScaled` against `getMaxReserves`), each of which
 *   refuses every mint; burning has no switch and no ceiling, so it is not read;
 * - DFiUSD's price in its pool against the coin it is paired with there (mUSDC on the local chain),
 *   from the pool's own price (`slot0`, read from the PoolManager's storage).
 *
 * How often DFiUSD traded below a threshold needs its price history, which this app does not keep:
 * that figure is the indexer's to serve, so it is not here.
 *
 * Plain version: whether you can mint and burn DFiUSD right now, and what it trades at in its pool
 * at this moment.
 */
export function useDfiusdTrust() {
  const client = usePublicClient({ chainId: chain.id });
  const pool = DFIUSD_PRICE_POOL;

  const query = useQuery({
    queryKey: ['dfiusdTrust', chain.id, RESERVE_MANAGER_ADDRESS, pool],
    enabled: client != null && RESERVE_MANAGER_IS_V2,
    refetchInterval: POLL_INTERVAL_MS.steady,
    staleTime: POLL_INTERVAL_MS.steady,
    refetchIntervalInBackground: false,
    queryFn: async (): Promise<DfiusdTrust> => {
      if (client == null) throw new Error('useDfiusdTrust ran without a client');
      const blockNumber = await client.getBlockNumber({ cacheTime: 0 });
      const at = { address: RESERVE_MANAGER_ADDRESS, abi: reserveManagerAbi, blockNumber } as const;
      const [mintEnabled, totalReservesScaled, maxReserves] = await Promise.all([
        client.readContract({ ...at, functionName: 'getIsMintEnabled' }),
        client.readContract({ ...at, functionName: 'getTotalReservesScaled' }),
        client.readContract({ ...at, functionName: 'getMaxReserves' }),
      ]);

      const market = await (async (): Promise<DfiusdMarketPrice> => {
        if (pool == null || !SWAP_VENUE_AVAILABLE) return { kind: 'no-pool' };
        const dfiusdIsCurrency0 =
          pool.currency0.toLowerCase() === INDEX_TOKEN.address.toLowerCase();
        const hub = dfiusdIsCurrency0 ? pool.currency1 : pool.currency0;
        const [poolManager, hubDecimals, quoteSymbol] = await Promise.all([
          client.readContract({
            address: UNISWAP_V4_QUOTER_ADDRESS,
            abi: uniswapV4Quoter,
            functionName: 'poolManager',
            blockNumber,
          }) as Promise<Address>,
          client.readContract({
            address: hub,
            abi: erc20Abi,
            functionName: 'decimals',
            blockNumber,
          }),
          client.readContract({ address: hub, abi: erc20Abi, functionName: 'symbol', blockNumber }),
        ]);
        const [slot0Word] = (await client.readContract({
          address: poolManager,
          abi: uniswapV4PoolManagerAbi,
          functionName: 'extsload',
          args: [[priceSlot(pool)]],
          blockNumber,
        })) as readonly Hex[];
        const sqrtPriceX96 = hexToBigInt(slot0Word) & ((1n << 160n) - 1n);
        if (sqrtPriceX96 === 0n) return { kind: 'not-open', quoteSymbol };
        // Raw currency1 per raw currency0, then whole hub coins per whole DFiUSD.
        const rawPrice = Number(sqrtPriceX96 * sqrtPriceX96) / Q192;
        const hubPerDfiusdRaw = dfiusdIsCurrency0 ? rawPrice : 1 / rawPrice;
        const price = hubPerDfiusdRaw * 10 ** (INDEX_TOKEN.decimals - hubDecimals);
        return { kind: 'price', price, quoteSymbol };
      })().catch((): DfiusdMarketPrice => ({ kind: 'unread' }));

      return {
        mintEnabled,
        atCeiling: totalReservesScaled >= maxReserves,
        market,
      };
    },
  });
  return steadyRead(query);
}
