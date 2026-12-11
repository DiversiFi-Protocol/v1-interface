import { type Address, isAddressEqual } from 'viem';

import { TIMELOCK_ADDRESS } from '@/constants/contracts';
import { findFund } from '@/constants/funds';
import { INDEX_TOKEN } from '@/constants/tokens';

import { fundShortName, useFundLabelsFromChain } from '@/hooks/Funds/useFundLabels';
import {
  type PendingChange,
  type ProtocolContract,
  type TargetChange,
  usePendingChanges,
} from '@/hooks/Governance/usePendingChanges';

import { truncateAddress } from '@/lib/addressUtils';
import { formatNumber } from '@/lib/numbers';

import InfoTip from '../InfoTip';
import { describeWait } from './formats';
import { joinList } from './fundDrawText';
import { belongsOn, opensAFreeze } from './pendingChangeScope';
import s from './reserves.module.css';

const Q96 = 2 ** 96;
const Q88 = 2 ** 88;

const percent = (fraction: number) =>
  formatNumber({
    value: fraction,
    type: 'percent',
    options: { minimumFractionDigits: 2, maximumFractionDigits: 4 },
  });
const feeQ96Text = (feeQ96: bigint | undefined) =>
  feeQ96 == null ? 'unread' : percent(Number(feeQ96) / Q96);
const bpsText = (bps: number | undefined) => (bps == null ? 'unread' : percent(bps / 10_000));
const targetText = (q88: bigint | undefined) => (q88 == null ? '0%' : percent(Number(q88) / Q88));

const blockTime = new Intl.DateTimeFormat('en', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const assetName = (target: { asset: Address; symbol?: string }) =>
  target.symbol ?? `${target.asset.slice(0, 6)}…${target.asset.slice(-4)}`;

/** How the notice names a protocol contract, given how it names a fund. */
type NameOf = (contract: ProtocolContract) => string;

/** An account a freeze change names: a protocol contract by name, the timelock, or its address. */
const accountName = (
  account: Address,
  protocolContract: ProtocolContract | undefined,
  nameOf: NameOf
) => {
  if (protocolContract != null) return nameOf(protocolContract);
  if (TIMELOCK_ADDRESS != null && isAddressEqual(account, TIMELOCK_ADDRESS))
    return 'the governance timelock';
  return truncateAddress(account);
};

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** One change as a sentence: what it is, from what, to what. */
const describeChange = (change: PendingChange, nameOf: NameOf): string => {
  switch (change.kind) {
    case 'never-freeze': {
      const name = capitalized(accountName(change.account, change.protocolContract, nameOf));
      return change.listed
        ? `${name} added to the never-freeze list`
        : `${name} taken off the never-freeze list`;
    }
    case 'freeze-list-admin':
      return `${capitalized(accountName(change.account, undefined, nameOf))} given the freeze list's admin role`;
    case 'freeze-list-repoint':
      return `${capitalized(change.token.role === 'index-token' ? INDEX_TOKEN.symbol : nameOf(change.token))} pointed at another freeze list, ${truncateAddress(change.newFreezeList)}`;
    case 'mint-fee':
      return `Mint fee from ${feeQ96Text(change.currentFeeQ96)} to ${feeQ96Text(change.newFeeQ96)} of the ${INDEX_TOKEN.symbol} minted`;
    case 'burn-fee':
      return `Burn fee from ${feeQ96Text(change.currentFeeQ96)} to ${feeQ96Text(change.newFeeQ96)}`;
    case 'deposit-fee':
      return `Deposit fee from ${bpsText(change.currentBps)} to ${bpsText(change.newBps)}`;
    case 'withdraw-fee':
      return `Exit fee from ${bpsText(change.currentBps)} to ${bpsText(change.newBps)}`;
    case 'management-fee':
      return `Management fee from ${bpsText(change.currentBps)} to ${bpsText(change.newBps)} a year`;
    case 'basket-eligibility':
      return change.eligible
        ? `${assetName(change)} may be added to the reserve basket`
        : `${assetName(change)} may no longer be in the reserve basket`;
    case 'basket-targets': {
      const moved = change.targets.filter(
        (target: TargetChange) => target.currentQ88 !== target.newQ88
      );
      return `Reserve basket targets: ${
        moved.length === 0
          ? 'set again, unchanged'
          : moved
              .map(
                (target) =>
                  `${assetName(target)} ${targetText(target.currentQ88)} to ${targetText(target.newQ88)}`
              )
              .join(', ')
      }`;
    }
  }
};

/**
 * What a freeze-protection change would let happen once it runs, in plain words, or undefined for a
 * basket or fee change, whose sentence already says it. Since contracts 7ad1adb the never-freeze
 * list is all that stops a freezer freezing a protocol contract, and a frozen one cannot move or
 * burn the tokens every exit through it moves, so a delisting is said as what it opens.
 */
const allowsText = (change: PendingChange, nameOf: NameOf): string | undefined => {
  switch (change.kind) {
    case 'never-freeze': {
      if (change.listedNow === change.listed) {
        return change.listed
          ? 'It is already on the list, so this changes nothing today.'
          : 'It is not on the list today, so this changes nothing.';
      }
      if (change.listed) {
        return 'Once it runs, no freezer can freeze it, and a freeze on it now ends.';
      }
      return change.protocolContract == null
        ? 'Once it runs, a freezer could freeze that account.'
        : 'Once it runs, a freezer could freeze it and stop every exit that goes through it.';
    }
    case 'freeze-list-admin':
      return TIMELOCK_ADDRESS != null && isAddressEqual(change.account, TIMELOCK_ADDRESS)
        ? 'Changes to the never-freeze list would then still wait in the timelock first.'
        : 'Once it runs, that account could at once let a freezer freeze protocol contracts and stop exits.';
    case 'freeze-list-repoint': {
      if (change.unprotected == null || change.unprotected.length === 0) {
        return 'Once it runs, that list decides who can be frozen on this token.';
      }
      return `Once it runs, a freezer could freeze ${joinList(change.unprotected.map(nameOf))} and stop every exit that goes through them.`;
    }
    default:
      return undefined;
  }
};

/** When a change can take effect, against the chain's own clock. */
const whenText = (readyAt: bigint, chainTime: bigint) => {
  const at = blockTime.format(new Date(Number(readyAt) * 1000));
  return readyAt <= chainTime
    ? `can take effect now (ready since ${at})`
    : `can take effect in ${describeWait(Number(readyAt - chainTime))}, from ${at}`;
};

/**
 * The changes waiting in the governance timelock to the basket, the mint and burn fees and what keeps the protocol
 * contracts from being frozen, each with when it can take effect. Hidden when nothing waits and the timelock's
 * history read in full, or where the app does not know the timelock.
 *
 * Plain version: if a fee or the coin mix behind DFiUSD is scheduled to change, this says what, from what to what, and
 * when it can happen.
 */
export default function PendingChanges() {
  const { data, isError } = usePendingChanges();
  const { labelOf } = useFundLabelsFromChain();
  const mayBeMissing = isError || data?.complete === false;

  const nameOf: NameOf = (contract) => {
    switch (contract.role) {
      case 'index-token':
        return `the ${INDEX_TOKEN.symbol} token contract`;
      case 'reserve-manager':
        return 'the reserve manager';
      case 'portfolio-manager':
      case 'savings-vault': {
        const fund = findFund(contract.fundVault);
        const fundName =
          fund == null
            ? truncateAddress(contract.fundVault)
            : fundShortName(labelOf(fund.savingsVault), fund);
        return `the ${fundName} fund's ${contract.role === 'portfolio-manager' ? 'portfolio manager' : 'savings vault'}`;
      }
    }
  };

  const shown = (data?.changes ?? []).filter((change) => belongsOn(change, 'reserves'));
  if (shown.length === 0 && !mayBeMissing) return null;

  return (
    <section className={s.pending} data-testid="pending-changes">
      <div className={s.labelRow}>
        <h2 className={s.panelTitle}>
          {shown.length === 0
            ? 'A scheduled change may be missing'
            : shown.length === 1
              ? 'A change is scheduled'
              : `${shown.length} changes are scheduled`}
        </h2>
        <InfoTip label="about scheduled changes" testId="pending-changes-info">
          A change can happen any time after its wait, so check before you send a transaction.
        </InfoTip>
      </div>
      {data != null && shown.length > 0 && (
        <ul>
          {shown.map((change, index) => {
            const allows = allowsText(change, nameOf);
            const opens = opensAFreeze(change);
            return (
              <li
                key={`${change.operationId}:${index}`}
                data-testid="pending-change"
                data-kind={change.kind}
                data-opens-freeze={opens ? 'true' : undefined}
              >
                <strong style={{ color: opens ? 'var(--crit)' : undefined }}>
                  {describeChange(change, nameOf)}
                </strong>{' '}
                <span className="dim">{whenText(change.readyAt, data.chainTime)}.</span>
                {allows != null && (
                  <span
                    style={{ color: opens ? 'var(--crit)' : 'var(--dim)' }}
                    data-testid="pending-change-allows"
                  >
                    {' '}
                    {allows}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {mayBeMissing && (
        <p className={s.note} data-testid="pending-changes-incomplete">
          Some scheduled changes didn’t load, so one may be missing.
        </p>
      )}
    </section>
  );
}
