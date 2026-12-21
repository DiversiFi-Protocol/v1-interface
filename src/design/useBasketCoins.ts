import { useMemo } from 'react';

import { RESERVE_MANAGER_IS_V2 } from '@/constants/contracts';

import { useReserveAssets } from '@/hooks/ReserveManager/useReserveAssets';

import { COINS, type Coin, liveBasketCoins } from './coinData';

/**
 * The coins in DFiUSD's basket, styled for the screens. The fixed list (`COINS`) where the reserve is the v1
 * BackingPool; on v2, the basket the reserve manager names now (`useReserveAssets`), undefined until it is read.
 */
export function useBasketCoins(): Coin[] | undefined {
  const { reserveAssets } = useReserveAssets();
  return useMemo(
    () => (RESERVE_MANAGER_IS_V2 ? reserveAssets && liveBasketCoins(reserveAssets) : COINS),
    [reserveAssets]
  );
}
