import AllocationRing from '@/design/AllocationRing';
import type { AllocationSlice } from '@/design/allocation';

import type { ReserveFigures, ReserveRow } from '@/hooks/ReserveManager/useReserveFigures';

import { heldAmount } from './formats';
import s from './reserves.module.css';

/** The coins held, as a ring with each coin's share and amount beside it. */
export default function Composition({
  figures,
  colorOf,
}: {
  figures: ReserveFigures;
  colorOf: (row: ReserveRow) => string;
}) {
  const { rows, composition, availableScaled } = figures;
  // The held coins back DFiUSD without earning anything, and the reserve pays them out on a redemption.
  const slices: AllocationSlice[] | undefined = rows?.map((row) => ({
    key: row.address,
    name: row.symbol,
    amount: row.heldScaled ?? 0n,
    share: row.share ?? 0,
    rateKind: 'none',
    status: 'normal',
    liquid: true,
    details: [],
  }));

  return (
    <section className={s.panel} aria-labelledby="reserve-composition-title">
      <h2 id="reserve-composition-title" className={s.panelTitle}>
        composition
      </h2>
      {rows == null || slices == null || composition !== 'ready' ? (
        <p className={s.note}>
          {composition === 'empty' ? 'Reserves are empty' : 'Composition unavailable'}
        </p>
      ) : (
        <AllocationRing
          testId="reserve-composition"
          slices={slices}
          colorOf={(_slice, index) => colorOf(rows[index])}
          formatAmount={heldAmount}
          center={
            <>
              <span className={s.label}>coins held</span>
              <span data-testid="reserve-coins-held">{heldAmount(availableScaled)}</span>
            </>
          }
        />
      )}
    </section>
  );
}
