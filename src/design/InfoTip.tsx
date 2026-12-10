import { type ReactNode, useId } from 'react';

import { Info } from 'lucide-react';

import s from './InfoTip.module.css';

/**
 * A small info icon whose explanation shows on hover or keyboard focus; a tap on a phone focuses it, so it opens there
 * too. Forms keep their explanations here instead of in sentences on the form.
 *
 * The explanation is placed against the nearest positioned ancestor, so the caller gives the form's title row
 * `position: relative` and the explanation spans the form's width wherever the icon sits.
 */
export default function InfoTip({
  label,
  testId,
  children,
}: {
  label: string;
  testId: string;
  children: ReactNode;
}) {
  const tipId = useId();
  return (
    <span className={s.infoTip}>
      <button
        type="button"
        className={s.infoButton}
        aria-label={label}
        aria-describedby={tipId}
        data-testid={testId}
      >
        <Info size={15} aria-hidden />
      </button>
      <span role="tooltip" id={tipId} className={s.infoText} data-testid={`${testId}-text`}>
        {children}
      </span>
    </span>
  );
}
