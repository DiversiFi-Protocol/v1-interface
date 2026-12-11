import { useSyncExternalStore } from 'react';

import { formatUnits } from 'viem';

import { INDEX_TOKEN } from '@/constants/tokens';

import { fundShortName, useFundLabels } from '@/hooks/Funds/useFundLabels';
import {
  type ProtocolActivitySummary,
  useProtocolActivity,
} from '@/hooks/ReserveManager/useProtocolActivity';

import { formatNumber, MustBigNumber } from '@/lib/numbers';
import { ACTIVITY_WINDOWS, type ActivityWindowKey } from '@/lib/protocolActivity';

import InfoTip from '../InfoTip';
import s from './reserves.module.css';

const WINDOW_KEYS = Object.keys(ACTIVITY_WINDOWS) as ActivityWindowKey[];

/** Above this a tile prints the compact form (`1.23M`), which still fits a phone's two columns. */
const COMPACT_THRESHOLD = 1_000_000;

/** A raw token amount for a tile: grouped to two decimals, or compact once it is large. */
const asTileAmount = (raw: bigint, decimals: number) => {
  const value = MustBigNumber(formatUnits(raw, decimals));
  if (value.gte(COMPACT_THRESHOLD)) {
    return formatNumber({ value, type: 'compact', options: { maximumFractionDigits: 2 } });
  }
  return value.toFormat(2, { decimalSeparator: '.', groupSeparator: ',', groupSize: 3 });
};

const dateTime = new Intl.DateTimeFormat('en', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const dateOnly = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });
const timeOnly = new Intl.DateTimeFormat('en', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** A block time, in seconds, as a local date and time. */
const atTime = (seconds: number) => dateTime.format(new Date(seconds * 1000));

const plural = (count: number, singular: string) =>
  `${count.toLocaleString('en')} ${singular}${count === 1 ? '' : 's'}`;

type ChartView = 'volume' | 'fees';

const VOLUME_SERIES = [
  { key: 'mintVolume', label: 'Mint', color: 'var(--signal)' },
  { key: 'burnVolume', label: 'Burn', color: 'var(--warn)' },
  { key: 'swapVolume', label: 'Swap', color: 'var(--ok)' },
] as const;

const FEE_SERIES = [
  { key: 'mintFees', label: 'Mint fees', color: 'var(--signal)' },
  { key: 'burnFees', label: 'Burn fees', color: 'var(--warn)' },
] as const;

/**
 * Says which stretch of the chain the figures cover, in the chain's own block times: the window's
 * two ends and the blocks read. A chain younger than the window is said to be, rather than its
 * whole history being passed off as the full span.
 */
function WindowCaption({
  summary,
  windowKey,
}: {
  summary: ProtocolActivitySummary;
  windowKey: ActivityWindowKey;
}) {
  const { label } = ACTIVITY_WINDOWS[windowKey];
  const chainStart = summary.chainStart ?? summary.windowStart;
  return (
    <p className={s.note} data-testid="activity-window">
      {summary.chainStartsInsideWindow ? (
        <>
          All time: {atTime(chainStart)} to {atTime(summary.windowEnd)}
        </>
      ) : (
        <>
          The last {label} by the chain&apos;s own clock: {atTime(summary.windowStart)} to{' '}
          {atTime(summary.windowEnd)}
        </>
      )}
      , blocks {summary.fromBlock.toLocaleString('en')} to {summary.toBlock.toLocaleString('en')}.
    </p>
  );
}

function Tile({
  label,
  value,
  unit,
  note,
}: {
  label: string;
  value: string;
  unit: string;
  note?: string;
}) {
  return (
    <div className={s.tile} data-testid="activity-tile" data-label={label}>
      <span className={s.label}>{label.toLowerCase()}</span>
      <span className={s.tileValue}>
        <span>{value}</span> <small>{unit}</small>
      </span>
      {note != null && <span className={s.tileNote}>{note}</span>}
    </div>
  );
}

/** Stacked bars, one per hour or day, each naming its times and figures when pointed at. */
function ActivityChart({
  summary,
  windowKey,
  view,
}: {
  summary: ProtocolActivitySummary;
  windowKey: ActivityWindowKey;
  view: ChartView;
}) {
  const hourly = ACTIVITY_WINDOWS[windowKey].bucketSeconds < 24 * 60 * 60;
  const series = view === 'volume' ? VOLUME_SERIES : FEE_SERIES;
  const bars = summary.buckets.map((bucket) => {
    const values = series.map(({ key }) => Number(formatUnits(bucket[key], INDEX_TOKEN.decimals)));
    return { bucket, values, total: values.reduce((sum, value) => sum + value, 0) };
  });
  const tallest = Math.max(...bars.map(({ total }) => total), 0);
  const tick = (seconds: number) => (hourly ? timeOnly : dateOnly).format(new Date(seconds * 1000));

  return (
    <>
      <div className={s.chart} role="img" aria-label={`${view} per ${hourly ? 'hour' : 'day'}`}>
        {bars.map(({ bucket, values }) => (
          <div
            key={bucket.start}
            className={s.bar}
            title={`${atTime(bucket.start)} to ${atTime(bucket.end)}\n${series
              .map(({ label }, index) => `${label}: ${values[index].toLocaleString('en')}`)
              .join('\n')}`}
          >
            {series.map(({ key, color }, index) => (
              <span
                key={key}
                style={{
                  height: tallest === 0 ? 0 : `${(values[index] / tallest) * 100}%`,
                  background: color,
                }}
              />
            ))}
          </div>
        ))}
      </div>
      <div className={s.axis}>
        <span>{bars.length > 0 && tick(bars[0].bucket.start)}</span>
        <span>{bars.length > 1 && tick(bars[bars.length - 1].bucket.start)}</span>
      </div>
      <div className={s.keys}>
        {series.map(({ key, label, color }) => (
          <span key={key}>
            <i className="dot" style={{ background: color }} />
            {label}
          </span>
        ))}
      </div>
    </>
  );
}

/**
 * The time window and the chart picked, kept outside the panel so they survive it being mounted
 * again.
 *
 * The page lays itself out again whenever the window crosses the tablet breakpoint (a resize, a
 * phone turned, a full-page screenshot), and that mounts this panel afresh. Held in the panel, the
 * choice went back to 7d and Volume while someone was reading 24h fees. Kept here, it lasts for
 * the visit, and the panel in the info drawer shares it.
 *
 * Plain version: the time range and chart you pick stay picked, even when the page rearranges.
 */
const chartSelection = (() => {
  let current: { windowKey: ActivityWindowKey; view: ChartView } = {
    windowKey: '7d',
    view: 'volume',
  };
  const listeners = new Set<() => void>();
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    snapshot: () => current,
    set: (change: Partial<typeof current>) => {
      current = { ...current, ...change };
      listeners.forEach((listener) => listener());
    },
  };
})();

export default function ProtocolActivity() {
  const { windowKey, view } = useSyncExternalStore(
    chartSelection.subscribe,
    chartSelection.snapshot
  );
  const setWindowKey = (key: ActivityWindowKey) => chartSelection.set({ windowKey: key });
  const setView = (next: ChartView) => chartSelection.set({ view: next });
  const { summary, funds, isLoading, isError, refetch } = useProtocolActivity(windowKey);
  const { labelOf } = useFundLabels();

  /*
   * Exits and the management fee are counted in shares, and each fund's share is its own token, so
   * they get one tile per fund rather than a sum across funds. On a chain with one fund the tiles
   * read exactly as they always did; with several, each names its fund by symbol and leverage.
   */
  const fundTiles = funds.map(({ fund, shareDecimals, shareSymbol }) => {
    const vaultTotals = summary?.totals.byVault[fund.savingsVault.toLowerCase()];
    return {
      fund,
      suffix: funds.length > 1 ? ` · ${fundShortName(labelOf(fund.savingsVault), fund)}` : '',
      unit: shareSymbol ?? 'shares',
      asShares: (raw: bigint) => (shareDecimals == null ? '-' : asTileAmount(raw, shareDecimals)),
      exitShares: vaultTotals?.exitShares ?? 0n,
      managementFeeShares: vaultTotals?.managementFeeShares ?? 0n,
      exitCount: vaultTotals?.exits ?? 0,
    };
  });
  const asIndex = (raw: bigint) => asTileAmount(raw, INDEX_TOKEN.decimals);

  return (
    <section className={s.panel} aria-labelledby="protocol-activity-title">
      <div className={s.panelHead}>
        <div className={s.labelRow}>
          <h2 id="protocol-activity-title" className={s.panelTitle}>
            protocol activity
          </h2>
          <InfoTip label="what is counted" testId="activity-info">
            Swaps are the reserve’s own at-par swaps, and exits count the shares they burned.
          </InfoTip>
        </div>
        <div className={s.chips} role="group" aria-label="Time window">
          {WINDOW_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={windowKey === key}
              onClick={() => setWindowKey(key)}
            >
              {key}
            </button>
          ))}
        </div>
      </div>

      {summary == null ? (
        isLoading ? (
          <p className={s.note}>Reading the chain&apos;s events</p>
        ) : (
          <div className={s.retry}>
            <p className={s.note}>
              {isError
                ? 'The chain’s events could not be read. No totals are shown rather than partial ones.'
                : 'Nothing has been read yet.'}
            </p>
            <button type="button" className="btn btn-secondary" onClick={() => refetch()}>
              Try again
            </button>
          </div>
        )
      ) : (
        <>
          <WindowCaption summary={summary} windowKey={windowKey} />
          {isError && (
            <p className={s.note} style={{ color: 'var(--crit)' }}>
              The latest refresh failed, so these figures are from the read that ended at block{' '}
              {summary.toBlock.toLocaleString('en')}.
            </p>
          )}
          <div className={s.tiles}>
            <Tile
              label="Minted"
              value={asIndex(summary.totals.mintVolume)}
              unit={INDEX_TOKEN.symbol}
              note={plural(summary.totals.counts.mint, 'mint')}
            />
            <Tile
              label="Burned"
              value={asIndex(summary.totals.burnVolume)}
              unit={INDEX_TOKEN.symbol}
              note={plural(summary.totals.counts.burn, 'burn')}
            />
            <Tile
              label="Swapped"
              value={asIndex(summary.totals.swapVolume)}
              unit={INDEX_TOKEN.symbol}
              note={plural(summary.totals.counts.swap, 'swap')}
            />
            {fundTiles.map((tile) => (
              <Tile
                key={`exited-${tile.fund.savingsVault}`}
                label={`Exited${tile.suffix}`}
                value={tile.asShares(tile.exitShares)}
                unit={tile.unit}
                note={plural(tile.exitCount, 'exit')}
              />
            ))}
            <Tile
              label="Mint fees"
              value={asIndex(summary.totals.mintFees)}
              unit={INDEX_TOKEN.symbol}
              note="Kept in the reserves"
            />
            <Tile
              label="Burn fees"
              value={asIndex(summary.totals.burnFees)}
              unit={INDEX_TOKEN.symbol}
              note="Kept in the reserves"
            />
            {fundTiles.map((tile) => (
              <Tile
                key={`management-fee-${tile.fund.savingsVault}`}
                label={`Management fee${tile.suffix}`}
                value={tile.asShares(tile.managementFeeShares)}
                unit={tile.unit}
                note="Minted to the fee recipient"
              />
            ))}
          </div>

          <div className={s.panelHead}>
            <span className={s.label}>
              {INDEX_TOKEN.symbol} per{' '}
              {ACTIVITY_WINDOWS[windowKey].bucketSeconds < 86_400 ? 'hour' : 'day'}
            </span>
            <div className={s.chips} role="group" aria-label="Chart">
              {(['volume', 'fees'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={view === key}
                  onClick={() => setView(key)}
                >
                  {key === 'volume' ? 'Volume' : 'Fees'}
                </button>
              ))}
            </div>
          </div>
          <ActivityChart summary={summary} windowKey={windowKey} view={view} />
        </>
      )}
    </section>
  );
}
