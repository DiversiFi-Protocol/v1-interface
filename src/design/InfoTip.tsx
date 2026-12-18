import { type ReactNode, useEffect, useId, useRef, useState } from 'react';

import { Info } from 'lucide-react';

import s from './InfoTip.module.css';

/**
 * A small info icon whose explanation shows on hover or keyboard focus; a tap on a phone focuses it, so it opens there
 * too. Forms keep their explanations here instead of in sentences on the form.
 *
 * The explanation is placed against the nearest positioned ancestor, so the caller gives the form's title row
 * `position: relative` and the explanation spans the form's width wherever the icon sits. Where that ancestor is a
 * bordered box rather than a title row inside one, `textClassName` lets the caller move the explanation onto the box's
 * own edges.
 *
 * An `interactive` tip holds controls (such as a Modify button and its field), so it is a group rather than a tooltip,
 * and a press on the icon also pins it open until a press outside it or Escape, so the pointer can leave it while the
 * field is in use.
 */
export default function InfoTip({
  label,
  testId,
  interactive = false,
  textClassName,
  children,
}: {
  label: string;
  testId: string;
  interactive?: boolean;
  textClassName?: string;
  children: ReactNode;
}) {
  const tipId = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    if (!pinned) return;
    const unpinOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setPinned(false);
    };
    const unpinOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPinned(false);
    };
    document.addEventListener('pointerdown', unpinOutside);
    document.addEventListener('keydown', unpinOnEscape);
    return () => {
      document.removeEventListener('pointerdown', unpinOutside);
      document.removeEventListener('keydown', unpinOnEscape);
    };
  }, [pinned]);

  return (
    <span ref={rootRef} className={s.infoTip} data-open={interactive && pinned}>
      <button
        type="button"
        className={s.infoButton}
        aria-label={label}
        {...(interactive
          ? {
              'aria-expanded': pinned,
              'aria-controls': tipId,
              onClick: () => setPinned((open) => !open),
            }
          : { 'aria-describedby': tipId })}
        data-testid={testId}
      >
        <Info size={15} aria-hidden />
      </button>
      <span
        role={interactive ? 'group' : 'tooltip'}
        aria-label={interactive ? label : undefined}
        id={tipId}
        className={textClassName ? `${s.infoText} ${textClassName}` : s.infoText}
        data-testid={`${testId}-text`}
      >
        {children}
      </span>
    </span>
  );
}
