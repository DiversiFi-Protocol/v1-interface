import type { UsdPrimeOutlook } from '@/lib/vaults/usdPrimeOutlook';

import LineWithTip from './LineWithTip';
import { describeUncheckedOutlook, type LossWarning } from './usdPrimeWarningWords';
import s from './vaults.module.css';

/**
 * The box above USD Prime's figures while a loss is scheduled or a borrower is late, and a line under it, or in its
 * place, while the page cannot look for either, so a failed read never passes for good news. The figures below it are
 * today's. A warning of an older block stays, tagged, until the new block's answer lands.
 */
export default function UsdPrimeWarning({
  warning,
  outlook,
  isUpdating,
}: {
  warning: LossWarning | undefined;
  /** Null when nothing of the newest one could be read. */
  outlook: UsdPrimeOutlook | null;
  isUpdating: boolean;
}) {
  const unchecked = describeUncheckedOutlook(outlook);
  return (
    <>
      {warning != null && (
        <div className={s.warningBox} data-testid="usd-prime-warning">
          {isUpdating && (
            <span className={s.updatingTag} data-testid="usd-prime-warning-updating">
              updating
            </span>
          )}
          <LineWithTip
            text={warning.title}
            tipLabel="About this warning"
            testId="usd-prime-warning-title"
            className={s.warn}
          >
            {warning.explanation.map((paragraph) => (
              <span key={paragraph}>{paragraph}</span>
            ))}
          </LineWithTip>
          <p className={s.warningDetail} data-testid="usd-prime-warning-detail">
            {warning.detail}
          </p>
        </div>
      )}
      {unchecked != null && (
        <p className={s.warn} data-testid="usd-prime-outlook-unchecked">
          {unchecked}
        </p>
      )}
    </>
  );
}
