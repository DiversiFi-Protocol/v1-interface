import type { ReactNode } from 'react';

import InfoTip from '@/design/InfoTip';

import s from './vaults.module.css';

/** Forbids a line break where it stands, so a line that wraps on a phone never leaves its icon alone on the next one. */
const WORD_JOINER = '⁠';

/** One line of text that ends in an info icon, which opens its explanation against the line or a positioned parent. */
export default function LineWithTip({
  text,
  tipLabel,
  testId,
  className = '',
  children,
}: {
  text: string;
  tipLabel: string;
  testId: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <p className={`${s.lineWithTip} ${className}`}>
      <span data-testid={testId}>{text}</span>
      {WORD_JOINER}
      <InfoTip label={tipLabel} testId={`${testId}-info`}>
        {children}
      </InfoTip>
    </p>
  );
}
