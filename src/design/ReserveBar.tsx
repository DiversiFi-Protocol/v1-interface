// The live reserve bar from diversifi.tech (web/components/ReserveBar.tsx). Same look and behaviour, except where the
// labels under the bar sit and their one size; the numbers come from the client's own reading (useReserveReading)
// instead of the site's chain reads.
import { useEffect, useRef, useState } from 'react';

import s from './ReserveBar.module.css';
import { coinUrl, fmtK, hhmm } from './coinData';
import type { ReserveReading } from './useReserveReading';

type Props = {
  reading: ReserveReading;
  size?: 'lg' | 'md' | 'sm';
  readout?: boolean;
  showTotal?: boolean;
  animate?: boolean;
  /** Default readout shows whether the basket is on target and how many issuers and coins back it. */
  status?: boolean;
};

const BAR_H = { lg: 72, md: 40, sm: 12 };

export function ReserveBar({
  reading,
  size = 'md',
  readout = false,
  showTotal = true,
  animate = true,
  status = false,
}: Props) {
  const live = reading.mode === 'live' ? reading : undefined;
  const isLive = live != null;
  const root = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(560);
  const [p, setP] = useState(animate ? 0 : 1);
  const [shown, setShown] = useState(!animate);
  const [settled, setSettled] = useState(!animate);
  const [hover, setHover] = useState(-1);
  const touch = useRef(false);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver((e) => setW(e[0].contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Settle once on entering the viewport: scaleX 0→1 (overshoot), shares count up (ease-out quart).
  const started = useRef(false);
  const timers = useRef({ raf: 0, done: 0 });
  useEffect(
    () => () => {
      cancelAnimationFrame(timers.current.raf);
      clearTimeout(timers.current.done);
    },
    []
  );
  useEffect(() => {
    if (!animate || started.current || !isLive) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const go = () => {
      started.current = true;
      setShown(true);
      if (reduce) {
        setP(1);
        setSettled(true);
        return;
      }
      const t0 = performance.now();
      const step = (t: number) => {
        const k = Math.min(1, (t - t0) / 1600);
        setP(1 - Math.pow(1 - k, 4));
        if (k < 1) timers.current.raf = requestAnimationFrame(step);
      };
      timers.current.raf = requestAnimationFrame(step);
      timers.current.done = window.setTimeout(() => setSettled(true), 2600);
    };
    const el = root.current!;
    const io = new IntersectionObserver(
      (es) => {
        if (es[0].isIntersecting) {
          io.disconnect();
          go();
        }
      },
      { threshold: 0.25 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [animate, isLive]);

  const { coins } = reading;
  // With nothing read, or nothing held, there are no shares to draw: each coin keeps its usual width, in grey.
  const holding = live != null && live.figures.some(({ current }) => current > 0);
  const widths = coins.map((c, i) => (holding ? live.figures[i].current : c.s));
  const minCol = ((w - 12) * Math.min(...widths)) / 100;
  const stagger = size !== 'sm' && minCol < (size === 'lg' ? 64 : 52);
  const labelFs = minCol < 36 ? 11 : size === 'lg' ? 13 : 12;
  // Two rows once the columns are narrower than a label. The last coin is always in the lower row: its label ends at
  // the bar's right end and can reach back past its own column, and only the upper row has other coins' marks beside it.
  const inLowerRow = (i: number) => stagger && (coins.length - 1 - i) % 2 === 0;
  // The lower row's mark ends level with the upper row's text (.lab: 8px above, two lines of 1.2em, 4px between), so
  // the two rows never share a line.
  const lowerRowStem = 14 + 8 + labelFs * 2.4 + 4;
  // Issuers counted from the coin list (DAI and USDS share one).
  const issuers = new Set(coins.map((c) => c.issuer)).size;

  const h = hover >= 0 && isLive ? hover : -1;
  const readoutOf = ({ figures, total }: NonNullable<typeof live>) => {
    const hovered = figures[h];
    if (hovered != null) {
      return {
        label: coins[h].t,
        color: coins[h].color,
        value: hovered.current.toFixed(1) + '%',
        scope:
          (showTotal ? fmtK(hovered.held) + ' held · ' : '') +
          'target ' +
          hovered.target.toFixed(1) +
          '%',
      };
    }
    if (status) {
      // Balanced when every coin is within 0.05 percentage points of its target.
      const balanced = figures.every(({ current, target }) => Math.abs(current - target) < 0.05);
      return {
        label: 'RESERVE STATUS',
        color: '',
        value: balanced ? 'balanced' : 'off target',
        scope: `${issuers} issuers · ${coins.length} coins`,
      };
    }
    return {
      label: 'RESERVE',
      color: '',
      value: showTotal ? fmtK(total) : 'multi-issuer',
      scope: showTotal ? 'every basket coin' : 'no single issuer',
    };
  };
  const rd =
    live != null
      ? readoutOf(live)
      : {
          label: status ? 'RESERVE STATUS' : 'RESERVE',
          color: '',
          value: '-',
          scope:
            reading.mode === 'loading'
              ? 'reading the reserve contract'
              : 'could not read the reserve contract',
        };

  const onSegClick = (i: number) => (e: React.MouseEvent) => {
    // Touch: first tap shows the readout, second follows the link.
    if (touch.current && hover !== i) {
      e.preventDefault();
      setHover(i);
    }
  };

  return (
    <div
      ref={root}
      className={s.root}
      onMouseLeave={() => setHover(-1)}
      onPointerDown={(e) => {
        touch.current = e.pointerType === 'touch';
      }}
    >
      {size !== 'sm' && (
        <div aria-hidden="true" className="ruler" style={{ marginBottom: 10 }}>
          {Array.from({ length: 21 }, (_, i) => (
            <i key={i} />
          ))}
        </div>
      )}
      <div
        className={s.bar}
        style={{ height: BAR_H[size], transform: shown || !isLive ? 'scaleX(1)' : 'scaleX(0)' }}
      >
        {coins.map((c, i) => (
          <a
            key={c.t}
            href={coinUrl(c)}
            target="_blank"
            rel="noopener"
            aria-label={`${c.t}${live ? `, ${live.figures[i].current.toFixed(1)} percent of the reserve` : ''}.${coinUrl(c) ? ' Opens its balance on Etherscan.' : ''}`}
            onMouseEnter={() => isLive && setHover(i)}
            onFocus={() => isLive && setHover(i)}
            onBlur={() => setHover(-1)}
            onClick={onSegClick(i)}
            className={s.seg}
            style={{
              flex: `${widths[i]} 1 0px`,
              background: holding ? c.color : 'var(--line)',
              opacity: h >= 0 && h !== i ? 0.28 : 1,
            }}
          />
        ))}
      </div>
      {size !== 'sm' && (
        <div className={s.labels} aria-hidden="true" data-testid="reserve-bar-labels">
          {coins.map((c, i) => (
            <div
              key={c.t}
              onMouseEnter={() => isLive && setHover(i)}
              className={s.col}
              style={{
                flex: `${widths[i]} 1 0px`,
                opacity: !shown && isLive ? 0 : h >= 0 && h !== i ? 0.35 : 1,
                transitionDelay: settled ? '0ms' : 500 + i * 110 + 'ms',
              }}
            >
              <i className={s.stem} style={{ height: inLowerRow(i) ? lowerRowStem : 14 }} />
              <div className={s.lab}>
                <span style={{ fontSize: labelFs }} className={s.ticker}>
                  {c.t}
                </span>
                <span
                  style={{ fontSize: labelFs }}
                  className={reading.mode === 'loading' ? `${s.share} skel` : s.share}
                >
                  {live
                    ? (live.figures[i].current * (shown ? p : 1)).toFixed(1) + '%'
                    : reading.mode === 'loading'
                      ? '00.0%'
                      : '-'}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
      {readout && (
        <div className={s.readout} aria-live="polite">
          <span className={s.rdLabel}>
            {rd.color && <i className="sw" style={{ background: rd.color }} />}
            {rd.label}
          </span>
          <span className={s.rdValue}>{rd.value}</span>
          <span className={s.rdScope}>
            {rd.scope}
            {/* Hidden, or a screen reader would announce the unchanged status again whenever the time moves on. */}
            {live && <span aria-hidden="true"> · as of {hhmm(live.readAt)} UTC</span>}
          </span>
        </div>
      )}
    </div>
  );
}
