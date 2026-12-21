import type { AllocationDrift } from '@/hooks/ReserveManager/allocationDrift';

import { formatPoints, SMALLEST_TWO_DECIMAL_POINTS } from './formats';
import s from './reserves.module.css';

const asPercent = (share: number) => `${(share * 100).toFixed(2)}%`;

/**
 * Shown while the basket sits off its target, which is what a change of target leaves behind until swaps bring the
 * basket round to it. Hidden while the drift is unread: an unread basket supports no claim.
 */
export default function AllocationChange({ drift }: { drift: AllocationDrift | undefined }) {
  if (drift == null || !drift.offTarget) return null;
  const allClose = drift.assets.every(
    (asset) =>
      Math.abs((asset.currentShare - asset.targetShare) * 100) < SMALLEST_TWO_DECIMAL_POINTS
  );

  return (
    <details className={s.banner} data-testid="allocation-change">
      <summary>
        <i className="dot" style={{ background: 'var(--warn)' }} />
        <span>The reserves are undergoing an asset allocation change</span>
        <span className={s.bannerMore}>view progress</span>
      </summary>
      <div className={s.scroll}>
        <table className={s.table}>
          <caption className="sr-only">
            Each reserve asset's current share against its target
          </caption>
          <thead>
            <tr>
              <th scope="col">asset</th>
              <th scope="col">held</th>
              <th scope="col">target</th>
              <th scope="col">drift</th>
            </tr>
          </thead>
          <tbody>
            {drift.assets.map((asset) => (
              <tr key={asset.address}>
                <th scope="row">{asset.symbol}</th>
                <td>{asPercent(asset.currentShare)}</td>
                <td>{asPercent(asset.targetShare)}</td>
                <td>{formatPoints(asset.currentShare - asset.targetShare)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {allClose && (
        <p className={s.note}>
          Every asset is already within 0.01 percentage points of its target.
        </p>
      )}
      <p className={s.note}>
        Anyone can swap at par toward the target to bring the reserves back in line.
      </p>
    </details>
  );
}
