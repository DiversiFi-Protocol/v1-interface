import type { ReactNode } from 'react';

import AllocationRing from '@/design/AllocationRing';
import InfoTip from '@/design/InfoTip';
import type { AllocationSlice } from '@/design/allocation';
import type { Address } from 'viem';

import type { VaultEntry } from '@/constants/vaults';

import { useBorrowerHistory, useSharePrice } from '@/hooks/Indexer/useIndexer';
import { useShareValueHistory } from '@/hooks/Vaults/useUsdPrimeOutlook';
import { useLensInvestments, useMeasuredRate, type VaultSnapshot } from '@/hooks/Vaults/useVaults';

import { pastRateOf } from '@/lib/indexer/growth';
import { HAS_INDEXER } from '@/lib/indexer/indexer';
import { formatUnitsWithSymbol } from '@/lib/vaults/amounts';
import { STATUS_IMPAIRED, VENUE_SLICE_INDEX } from '@/lib/vaults/projectedRate';
import { formatSliceRowRate, fromUsdPrimeLens, VENUE_KEY } from '@/lib/vaults/usdPrimeInvestments';

import Figure from './Figure';
import { describePastRate, describeUsdPrimeRate } from './vaultFigures';
import s from './vaults.module.css';

const BORROWER_COLORS = [
  'var(--usdc)',
  'var(--dai)',
  'var(--usds)',
  'var(--usdt)',
  'var(--frxusd)',
  'var(--gho)',
];

/** Cash, then Aave, then the borrowers, as the lens orders them. */
const colorOf = (_slice: AllocationSlice, index: number) =>
  index === 0
    ? 'var(--dim)'
    : index === VENUE_SLICE_INDEX
      ? 'var(--fdusd)'
      : BORROWER_COLORS[(index - VENUE_SLICE_INDEX - 1) % BORROWER_COLORS.length];

/**
 * Where the USD Prime vault's money is, from its lens, with what it earned over the last month beside it. While the
 * lens cannot read Aave, every figure here is marked partial: none of them is the whole vault's.
 *
 * Plain version: a pie of the cash, the money at Aave and the money lent to each borrower, and the recent rate.
 */
export default function UsdPrimeInvestments({
  entry,
  lens,
  vault,
}: {
  entry: VaultEntry;
  lens: Address;
  vault: VaultSnapshot;
}) {
  const read = useLensInvestments(entry, vault.blockNumber);
  const history = useBorrowerHistory(entry.address, lens);
  const isPartial =
    read?.investments.slices[VENUE_SLICE_INDEX].allocation.status === STATUS_IMPAIRED;
  const formatAsset = (units: bigint) =>
    formatUnitsWithSymbol(units, vault.assetDecimals, vault.assetSymbol);
  const partialTag = isPartial && <span className={s.partialTag}>partial</span>;
  const isHistoryStale = history.isError && history.data != null;

  return (
    <section
      className={s.investments}
      aria-labelledby="usd-prime-investments-title"
      data-testid="usd-prime-investments"
    >
      <h2 id="usd-prime-investments-title" className="rail">
        INVESTMENTS
      </h2>
      {isPartial && (
        <p className={s.warn} data-testid="usd-prime-investments-partial">
          Partial: Aave could not be read, so these figures may be off.
        </p>
      )}
      <div className={s.investmentsBody}>
        {read == null ? (
          <p className={s.note}>
            {read === null ? 'Could not read the investments.' : 'Reading the investments…'}
          </p>
        ) : (
          <AllocationRing
            testId="usd-prime-pie"
            slices={fromUsdPrimeLens({
              ...read,
              formatAsset,
              isHistoryStale,
              history: !HAS_INDEXER
                ? undefined
                : (history.data ?? {
                    unavailable: history.isPending ? 'Reading…' : 'Unavailable',
                  }),
            })}
            colorOf={colorOf}
            defaultKey={VENUE_KEY}
            formatAmount={formatAsset}
            formatRate={formatSliceRowRate}
            center={
              <>
                <span className={s.centerLabel}>total {partialTag}</span>
                <span data-testid="usd-prime-pie-total">
                  {formatAsset(read.investments.totalAssets)}
                </span>
              </>
            }
          />
        )}
        <dl className={s.pastRate}>
          {HAS_INDEXER ? (
            <IndexedPastRate vault={vault} partialTag={partialTag} />
          ) : (
            <MeasuredPastRate vault={vault} partialTag={partialTag} />
          )}
        </dl>
      </div>
    </section>
  );
}

/** One share's past rate as the indexer recorded it. */
function IndexedPastRate({ vault, partialTag }: { vault: VaultSnapshot; partialTag: ReactNode }) {
  const sharePrice = useSharePrice(vault.entry.address);
  const history = useShareValueHistory(vault);
  if (sharePrice.data === undefined) {
    return sharePrice.isError ? (
      <PastRate
        value="Unavailable"
        detail="History is unavailable right now. Retrying."
        partialTag={false}
      />
    ) : (
      <PastRate value="Reading…" partialTag={false} />
    );
  }
  if (sharePrice.data === null) {
    return (
      <PastRate
        value="Not measurable yet"
        detail="No price history for this vault yet."
        partialTag={false}
      />
    );
  }
  return (
    <PastRate
      {...describeUsdPrimeRate(describePastRate(pastRateOf(sharePrice.data)), false, history)}
      partialTag={partialTag}
      isStale={sharePrice.isError}
    />
  );
}

/** The same, measured from the chain, in a build with no indexer. */
function MeasuredPastRate({ vault, partialTag }: { vault: VaultSnapshot; partialTag: ReactNode }) {
  const rate = useMeasuredRate(vault.entry, vault);
  const history = useShareValueHistory(vault);
  return (
    <PastRate
      {...describeUsdPrimeRate(rate.data, rate.isError, history)}
      partialTag={partialTag}
      isStale={rate.isError && rate.data != null}
    />
  );
}

function PastRate({
  value,
  detail,
  days,
  isChange = false,
  partialTag,
  isStale = false,
}: {
  value: string;
  detail?: string;
  /** How long the figure was measured over, once it is. */
  days?: number;
  /** The figure is a plain change, because a one-time loss or the like is in it. */
  isChange?: boolean;
  partialTag: ReactNode;
  /** The figure is the last one read, and reading it again is failing. */
  isStale?: boolean;
}) {
  const name = `${days ?? 30}-day ${isChange ? 'change' : 'rate'}`;
  const period = `the last ${days ?? 30} days${days == null ? ', or since launch if that is shorter' : ''}`;
  return (
    <Figure
      label={
        <span className={s.labelWithTip}>
          {name}
          <InfoTip label={`About the ${name}`} testId="usd-prime-past-rate-info">
            <span>
              {isChange
                ? `How much one share’s value changed over ${period}. Something that happened once would count many times over in a yearly rate.`
                : `How much one share grew over ${period}, as a yearly rate. Past growth, not a promise.`}
            </span>
          </InfoTip>
        </span>
      }
      value={
        <>
          {value} {partialTag} {isStale && <span className={s.partialTag}>stale</span>}
        </>
      }
      detail={detail}
      testId="usd-prime-past-rate"
    />
  );
}
