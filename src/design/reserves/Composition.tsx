import type { ReserveFigures, ReserveRow } from '@/hooks/ReserveManager/useReserveFigures';

import { formatNumber } from '@/lib/numbers';

import { heldAmount } from './formats';
import s from './reserves.module.css';

const RADIUS = 42;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** The coins held, as a ring with each coin's share and amount beside it. */
export default function Composition({
  figures,
  colorOf,
}: {
  figures: ReserveFigures;
  colorOf: (row: ReserveRow) => string;
}) {
  const { rows, composition, availableScaled } = figures;
  let drawn = 0;

  return (
    <section className={s.panel} aria-labelledby="reserve-composition-title">
      <h2 id="reserve-composition-title" className={s.panelTitle}>
        composition
      </h2>
      {rows == null || composition !== 'ready' ? (
        <p className={s.note}>
          {composition === 'empty' ? 'Reserves are empty' : 'Composition unavailable'}
        </p>
      ) : (
        <div className={s.composition} data-testid="reserve-composition">
          <div className={s.ring}>
            <svg viewBox="0 0 100 100" aria-hidden>
              {rows.map((row) => {
                const length = (row.share ?? 0) * CIRCUMFERENCE;
                const offset = -drawn;
                drawn += length;
                return (
                  <circle
                    key={row.address}
                    cx="50"
                    cy="50"
                    r={RADIUS}
                    fill="none"
                    stroke={colorOf(row)}
                    strokeWidth="11"
                    strokeDasharray={`${length} ${CIRCUMFERENCE - length}`}
                    strokeDashoffset={offset}
                    transform="rotate(-90 50 50)"
                  />
                );
              })}
            </svg>
            <div>
              <span className={s.label}>coins held</span>
              <span data-testid="reserve-coins-held">{heldAmount(availableScaled)}</span>
            </div>
          </div>
          <ul className={s.legend}>
            {rows.map((row) => (
              <li key={row.address} data-symbol={row.symbol}>
                <i className="dot" style={{ background: colorOf(row) }} />
                <span>{row.symbol}</span>
                <span>
                  {formatNumber({
                    value: row.share,
                    type: 'percent',
                    options: { minimumFractionDigits: 2, maximumFractionDigits: 2 },
                  })}
                </span>
                <span>{heldAmount(row.heldScaled)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
