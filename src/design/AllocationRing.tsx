import { type ReactNode, useId, useState } from 'react';

import s from './AllocationRing.module.css';
import InfoTip from './InfoTip';
import type { AllocationSlice } from './allocation';

const RADIUS = 42;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const STROKE_WIDTH = 11;
/** The selected segment is drawn wider, and still inside the 100 by 100 view box. */
const SELECTED_STROKE_WIDTH = 15;

const percent = (share: number) =>
  share.toLocaleString('en', {
    style: 'percent',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

/**
 * A vault's or a reserve's investments as a ring, with each slice's share and amount beside it. When slices carry
 * details, a segment or its row selects the slice, and its details are listed below.
 */
export default function AllocationRing({
  slices,
  colorOf,
  formatAmount,
  formatRate,
  center,
  defaultKey,
  testId,
}: {
  slices: AllocationSlice[];
  colorOf: (slice: AllocationSlice, index: number) => string;
  formatAmount: (amount: bigint) => string;
  /** Given for a pie whose slices earn: each row then says what its slice earns now. */
  formatRate?: (rateWad: bigint | undefined) => string;
  /** What the middle of the ring says, such as the total. */
  center: ReactNode;
  /** The slice whose details are listed until another is chosen; the first with details when not given. */
  defaultKey?: string;
  testId: string;
}) {
  const isSelectable = slices.some((slice) => slice.details.length > 0);
  const [chosenKey, setChosenKey] = useState(defaultKey);
  const selected = isSelectable
    ? (slices.find((slice) => slice.key === chosenKey) ??
      slices.find((slice) => slice.details.length > 0))
    : undefined;
  const detailsId = useId();
  let drawn = 0;

  return (
    <div className={s.allocation} data-testid={testId}>
      <div className={s.overview}>
        <div className={s.ring}>
          {/* The rows beside the ring select the same slices by keyboard and screen reader. */}
          <svg viewBox="0 0 100 100" aria-hidden>
            {slices.map((slice, index) => {
              const length = (slice.share ?? 0) * CIRCUMFERENCE;
              const offset = -drawn;
              drawn += length;
              const isSelected = selected?.key === slice.key;
              return (
                <circle
                  key={slice.key}
                  data-slice={slice.name}
                  data-selected={isSelectable ? isSelected : undefined}
                  className={isSelectable ? s.segment : undefined}
                  cx="50"
                  cy="50"
                  r={RADIUS}
                  fill="none"
                  stroke={colorOf(slice, index)}
                  strokeWidth={isSelected ? SELECTED_STROKE_WIDTH : STROKE_WIDTH}
                  strokeDasharray={`${length} ${CIRCUMFERENCE - length}`}
                  strokeDashoffset={offset}
                  transform="rotate(-90 50 50)"
                  onClick={isSelectable ? () => setChosenKey(slice.key) : undefined}
                />
              );
            })}
          </svg>
          <div className={s.center}>{center}</div>
        </div>
        <ul className={formatRate == null ? s.legend : `${s.legend} ${s.withRates}`}>
          {slices.map((slice, index) => {
            const cells = (
              <>
                <i className="dot" style={{ background: colorOf(slice, index) }} />
                <span className={s.name}>
                  {slice.name}
                  {slice.status !== 'normal' && <span className={s.tag}>{slice.status}</span>}
                </span>
                <span data-column="share">
                  {slice.share == null ? 'Unknown' : percent(slice.share)}
                </span>
                <span data-column="amount">
                  {slice.amount == null ? 'Unknown' : formatAmount(slice.amount)}
                </span>
                {formatRate != null && <span data-column="rate">{formatRate(slice.rateWad)}</span>}
              </>
            );
            return (
              <li key={slice.key} data-slice={slice.name}>
                {isSelectable ? (
                  <button
                    type="button"
                    className={s.row}
                    aria-pressed={selected?.key === slice.key}
                    aria-controls={detailsId}
                    onClick={() => setChosenKey(slice.key)}
                  >
                    {cells}
                  </button>
                ) : (
                  <div className={s.row}>{cells}</div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      {selected != null && (
        <section
          id={detailsId}
          className={s.details}
          aria-label={`${selected.name} details`}
          data-testid={`${testId}-details`}
        >
          <h3>{selected.name}</h3>
          {selected.details.length === 0 && <p>Nothing more to show.</p>}
          <dl>
            {selected.details.map(({ label, value, tip, tag }) => (
              <div key={label} data-detail={label}>
                <dt>
                  {label}
                  {tip != null && (
                    <InfoTip
                      label={`About ${label.toLowerCase()}`}
                      testId={`${testId}-${label.toLowerCase().replace(/ /g, '-')}-info`}
                    >
                      <span>{tip}</span>
                    </InfoTip>
                  )}
                </dt>
                <dd>
                  {value}
                  {tag != null && <span className={s.tag}>{tag}</span>}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  );
}
