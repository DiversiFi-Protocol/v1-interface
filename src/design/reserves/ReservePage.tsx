import { useMemo } from 'react';

import { RESERVE_MANAGER_IS_V2 } from '@/constants/contracts';

import { PROTOCOL_ACTIVITY_AVAILABLE } from '@/hooks/ReserveManager/useProtocolActivity';
import { type ReserveRow, useReserveFigures } from '@/hooks/ReserveManager/useReserveFigures';

import { COINS } from '../coinData';
import { useBasketCoins } from '../useBasketCoins';
import AllocationChange from './AllocationChange';
import Composition from './Composition';
import PendingChanges from './PendingChanges';
import ProtocolActivity from './ProtocolActivity';
import ReserveAssets from './ReserveAssets';
import ReserveHeadline from './ReserveHeadline';
import TrustStrip from './TrustStrip';
import WhoRunsDfiusd from './WhoRunsDfiusd';
import s from './reserves.module.css';

const FIXED_BASKET = COINS.map((coin) => coin.asset);

/**
 * DFiUSD's reserve, under the swap, mint and redeem panel. Ported from v2-interface's reserve page. The trust strip,
 * the surplus, the lent-out sentence, scheduled changes, protocol activity and "Who runs DFiUSD" exist only for the
 * v2 reserve manager; on the v1 pool the page keeps the totals, the assets and the composition.
 */
export default function ReservePage() {
  const figures = useReserveFigures(FIXED_BASKET);
  const coins = useBasketCoins();
  const colorOf = useMemo(() => {
    const byAddress = new Map(
      (coins ?? []).map((coin) => [coin.asset.address.toLowerCase(), coin.color])
    );
    return (row: ReserveRow) => byAddress.get(row.address.toLowerCase()) ?? 'var(--dim)';
  }, [coins]);

  return (
    <div className={s.page} data-testid="dfiusd-reserve">
      <ReserveHeadline figures={figures} />
      {RESERVE_MANAGER_IS_V2 && <TrustStrip />}
      <AllocationChange drift={figures.drift} />
      {RESERVE_MANAGER_IS_V2 && <PendingChanges />}
      <ReserveAssets figures={figures} colorOf={colorOf} />
      <Composition figures={figures} colorOf={colorOf} />
      {PROTOCOL_ACTIVITY_AVAILABLE && <ProtocolActivity />}
      {RESERVE_MANAGER_IS_V2 && <WhoRunsDfiusd />}
    </div>
  );
}
