import type { ReserveFigures, ReserveRow } from '@/hooks/ReserveManager/useReserveFigures';

import { formatNumber } from '@/lib/numbers';

import AddressLink from './AddressLink';
import { formatDriftVsTarget, heldAmount } from './formats';
import s from './reserves.module.css';

const percent = (fraction: number | undefined) =>
  fraction == null
    ? '-'
    : formatNumber({
        value: fraction,
        type: 'percent',
        options: { minimumFractionDigits: 2, maximumFractionDigits: 2 },
      });

/** Each reserve asset: its share of the coins held against its target, and how much the reserve holds. */
export default function ReserveAssets({
  figures,
  colorOf,
}: {
  figures: ReserveFigures;
  colorOf: (row: ReserveRow) => string;
}) {
  const { rows, basketUnread } = figures;

  return (
    <section className={s.panel} aria-labelledby="reserve-assets-title">
      <h2 id="reserve-assets-title" className={s.panelTitle}>
        reserve assets
      </h2>
      {basketUnread ? (
        <p className={s.note}>
          The reserve basket could not be read, so the reserve assets cannot be shown right now.
        </p>
      ) : rows == null ? (
        <p className={s.note}>reading the reserve basket</p>
      ) : (
        <div className={s.scroll}>
          <table className={s.table} data-testid="reserve-assets">
            <thead>
              <tr>
                <th scope="col">asset</th>
                <th scope="col">share</th>
                <th scope="col">target</th>
                <th scope="col">vs target</th>
                <th scope="col">reserve</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.address} data-symbol={row.symbol}>
                  <th scope="row">
                    <span className={s.assetName}>
                      <i className="dot" style={{ background: colorOf(row) }} />
                      {row.symbol}
                    </span>
                    <AddressLink address={row.address} label={`${row.symbol} address`} />
                  </th>
                  <td data-column="share">{percent(row.share)}</td>
                  <td data-column="target">{percent(row.targetShare)}</td>
                  <td data-column="drift">
                    {row.share == null || row.targetShare == null
                      ? '-'
                      : formatDriftVsTarget((row.share - row.targetShare) * 100)}
                  </td>
                  <td data-column="reserve">{heldAmount(row.heldScaled)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
