import type { ReactNode } from 'react';

import { AUDITS, type Audit } from '@/constants/audits';
import { INDEX_TOKEN } from '@/constants/tokens';

import { freezeGate } from '@/hooks/Governance/freezeGate';
import { useDfiusdGovernance } from '@/hooks/Governance/useDfiusdGovernance';
import { useDfiusdTrust } from '@/hooks/ReserveManager/useDfiusdTrust';

import { formatNumber } from '@/lib/numbers';

import InfoTip from '../InfoTip';
import s from './reserves.module.css';

function TrustItem({
  kind,
  label,
  value,
  tone,
  tip,
}: {
  kind: string;
  label: string;
  value: ReactNode;
  tone?: 'good' | 'warning';
  tip?: { label: string; text: ReactNode };
}) {
  return (
    <div className={s.trustItem} data-testid="trust-item" data-item={kind}>
      <div className={s.labelRow}>
        <span className={s.label}>{label}</span>
        {tip != null && (
          <InfoTip label={tip.label} testId={`trust-${kind}-info`}>
            {tip.text}
          </InfoTip>
        )}
      </div>
      <div
        className={s.trustValue}
        style={{
          color: tone === 'good' ? 'var(--ok)' : tone === 'warning' ? 'var(--warn)' : undefined,
        }}
        data-testid="trust-value"
      >
        {value}
      </div>
    </div>
  );
}

const AuditLink = ({ audit }: { audit: Audit }) => (
  <a href={audit.href} target="_blank" rel="noopener noreferrer" data-testid="audit-link">
    {audit.auditor}, {audit.date}
  </a>
);

/** Which outside audits cover DFiUSD, and, where none does, what the existing reports reviewed. */
function AuditNote() {
  const covering = AUDITS.filter((audit) => audit.covers.dfiusd);
  return (
    <span className={s.audit} data-testid="audit-note">
      {covering.length > 0 ? (
        <>
          Audited by{' '}
          {covering.map((audit, index) => (
            <span key={audit.href}>
              {index > 0 && ', '}
              <AuditLink audit={audit} />
            </span>
          ))}
          .
        </>
      ) : (
        <>
          Not audited yet
          {AUDITS.map((audit, index) => (
            <span key={audit.href}>
              {index === 0 ? '; ' : ', and '}
              <AuditLink audit={audit} /> covered {audit.scope}
            </span>
          ))}
          .
        </>
      )}
    </span>
  );
}

/** DFiUSD's price in its pool now, whether minting and burning are open, and its audits. v2 only. */
export default function TrustStrip() {
  const { data, isError } = useDfiusdTrust();
  // Who could let DFiUSD or the reserve manager be frozen: the freeze list's admins and governance.
  const { data: governance } = useDfiusdGovernance();
  const freezingGivenUp = governance?.freeze.kind === 'disabled';
  const gate = freezeGate(
    governance == null || !governance.complete
      ? undefined
      : [
          ...(governance.freeze.kind === 'list' ? governance.freeze.admins : []),
          ...governance.governance,
        ]
  );
  const unread = isError ? 'did not read' : '-';

  const market = data?.market;
  const priceValue =
    market == null
      ? unread
      : market.kind === 'price'
        ? `${formatNumber({ value: market.price, options: { minimumFractionDigits: 4, maximumFractionDigits: 4 } })} ${market.quoteSymbol}`
        : market.kind === 'not-open'
          ? 'No pool open'
          : market.kind === 'unread'
            ? 'did not read'
            : 'No pool on this network';

  const mintValue =
    data == null
      ? unread
      : !data.mintEnabled
        ? 'Paused by the maintainer'
        : data.atCeiling
          ? 'Closed: reserve ceiling reached'
          : 'Open';

  return (
    <div className={s.trust} data-testid="dfiusd-trust-strip">
      <TrustItem
        kind="price"
        label="price now"
        value={priceValue}
        tip={{
          label: 'how the price is read',
          text: `The current price of one ${INDEX_TOKEN.symbol} on Uniswap${
            market?.kind === 'price' || market?.kind === 'not-open'
              ? `, in ${market.quoteSymbol}`
              : ''
          }.`,
        }}
      />
      <TrustItem
        kind="mint"
        label="mint"
        value={mintValue}
        tone={data == null ? undefined : mintValue === 'Open' ? 'good' : 'warning'}
        tip={{
          label: 'how minting being open is read',
          text: 'Open while the maintainer has minting on and the reserves are under their ceiling.',
        }}
      />
      <TrustItem
        kind="burn"
        label="burn"
        value="Always open"
        tone="good"
        tip={{
          label: 'why burning is always open',
          text: freezingGivenUp
            ? 'No pause or ceiling can stop a burn.'
            : `No pause or ceiling can stop a burn, only a freeze of ${INDEX_TOKEN.symbol} or the reserve manager, ${gate.clause}.`,
        }}
      />
      <TrustItem kind="audit" label="audits" value={<AuditNote />} />
    </div>
  );
}
