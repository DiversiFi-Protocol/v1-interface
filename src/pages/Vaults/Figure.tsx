import type { ReactNode } from 'react';

import s from './vaults.module.css';

/** One labelled figure on a vault card or page. */
export default function Figure({
  label,
  value,
  detail,
  testId,
}: {
  label: ReactNode;
  value: ReactNode;
  detail?: ReactNode;
  testId: string;
}) {
  return (
    <div className={s.figure}>
      <dt>{label}</dt>
      <dd data-testid={testId}>{value}</dd>
      {detail != null && <dd className={s.detail}>{detail}</dd>}
    </div>
  );
}
