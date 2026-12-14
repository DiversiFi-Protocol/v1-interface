import { useUsdPrimeOutlook } from '@/hooks/Vaults/useUsdPrimeOutlook';
import type { VaultSnapshot } from '@/hooks/Vaults/useVaults';

import type { UsdPrimeState } from '@/lib/vaults/usdPrime';

import LineWithTip from './LineWithTip';
import { describeLossWarning, describeUncheckedOutlook } from './usdPrimeWarningWords';
import s from './vaults.module.css';

/**
 * The box above USD Prime's figures while a loss is scheduled or a borrower is late, and a line in its place when the
 * page could not look for either, so a failed read never passes for good news. The figures below it are today's.
 */
export default function UsdPrimeWarning({
  vault,
  state,
}: {
  vault: VaultSnapshot;
  state: UsdPrimeState;
}) {
  const outlook = useUsdPrimeOutlook(vault);
  if (outlook === undefined) return null;
  const warning = outlook == null ? undefined : describeLossWarning(vault, state, outlook);
  const unchecked = describeUncheckedOutlook(outlook);
  return (
    <>
      {warning != null && (
        <div className={s.warningBox} data-testid="usd-prime-warning">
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
