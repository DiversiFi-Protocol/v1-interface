import { Link } from 'react-router-dom';
import { useAccount } from 'wagmi';

import { vaultPagePath } from '@/constants/routes';
import type { VaultEntry } from '@/constants/vaults';

import { useMeasuredRate, useQueueTiming, useVaultSnapshot } from '@/hooks/Vaults/useVaults';

import { truncateAddress } from '@/lib/addressUtils';
import { VAULT_ADAPTERS } from '@/lib/vaults/adapters';
import { formatDollars, formatUnitsWithSymbol } from '@/lib/vaults/amounts';
import { NoVaultContractError } from '@/lib/vaults/overview';
import { withdrawalWaitBadge } from '@/lib/vaults/withdrawalSteps';

import Figure from './Figure';
import { describeRate, describeWalletPosition, isDollarAsset } from './vaultFigures';
import s from './vaults.module.css';

/**
 * One vault at a glance: its name and share symbol, its asset, how money goes in and out, how much its shares are
 * worth in its asset's own units (and in dollars only where the asset has a real price), its measured rate, the
 * wallet's position, and its reviewed description. The whole card opens the vault's page. Ported from v2-interface's
 * `pages/Vaults/VaultCard.tsx`: every kind but USD Prime also says how long a withdrawal waits, and a
 * queued-withdrawal vault says when its queue next pays out and how much it can pay now.
 *
 * The position counts what the wallet has waiting in requests as well as the shares in it, and lists each part,
 * because a request still belongs to the holder.
 *
 * Plain version: a summary of one vault, with a link to the page where you can put money in or take it out.
 */
export default function VaultCard({ entry }: { entry: VaultEntry }) {
  const { isConnected } = useAccount();
  const snapshot = useVaultSnapshot(entry);
  const vault = snapshot.data;
  const rate = useMeasuredRate(entry, vault?.shareDecimals);
  const isDollar = isDollarAsset(vault?.asset);
  const adapter = VAULT_ADAPTERS[entry.kind];
  const rateText = describeRate(rate.data, rate.isError);
  const queueTiming = useQueueTiming(entry);
  const waitBadge =
    entry.kind === 'usd-prime'
      ? null
      : withdrawalWaitBadge({
          kind: entry.kind,
          assetSymbol: vault?.assetSymbol ?? 'asset',
          estimatedReadySeconds: entry.estimatedReadySeconds,
          timing: queueTiming.data,
        });
  const nextPayout = (() => {
    if (entry.kind !== 'queued-withdrawal') return null;
    if (queueTiming.data == null) {
      return queueTiming.isError ? 'Queue: next payout not read' : null;
    }
    const day = new Date(Number(queueTiming.data.nextEpochStartsAt) * 1000).toLocaleDateString(
      'en',
      { month: 'short', day: 'numeric' }
    );
    return `Queue: next payout ${day}`;
  })();
  const inAsset = (units: bigint) =>
    formatUnitsWithSymbol(units, vault?.assetDecimals, vault?.assetSymbol);

  const { position, waitingLines, leftOutNote } = describeWalletPosition(
    entry.kind,
    vault,
    isConnected
  );
  const positionDetail =
    waitingLines.length > 0 ? (
      <span style={{ display: 'flex', flexDirection: 'column' }} data-testid="vault-card-waiting">
        {waitingLines.map((line) => (
          <span key={line}>{line}</span>
        ))}
        {leftOutNote != null && <span>{leftOutNote}</span>}
      </span>
    ) : (
      leftOutNote
    );

  return (
    <article className={s.card} data-testid="vault-card" data-vault={entry.address.toLowerCase()}>
      <Link
        to={vaultPagePath(entry.address)}
        className={s.cardLink}
        aria-label={`Open ${vault?.name ?? truncateAddress(entry.address)}`}
      >
        <div className={s.cardHead}>
          <span className={s.cardName} data-testid="vault-card-name">
            {vault?.name ?? truncateAddress(entry.address)}
          </span>
          {vault != null && <span className={`${s.mono} ${s.small}`}>{vault.symbol}</span>}
          <span className={s.badge} data-testid="vault-card-kind" title={adapter.explanation}>
            {adapter.label}
          </span>
        </div>

        {waitBadge != null && (
          <div className={s.cardTags}>
            <span
              className={s.chip}
              data-testid="vault-card-wait"
              title={
                entry.kind === 'erc7540' && entry.estimatedReadySeconds != null
                  ? 'Our estimate of how long a withdrawal takes to settle.'
                  : entry.kind === 'queued-withdrawal'
                    ? `Until the next epoch, plus Railgun’s unlock time if staked ${vault?.assetSymbol ?? 'asset'} must be freed.`
                    : undefined
              }
            >
              {waitBadge}
            </span>
            {nextPayout != null && (
              <span className={s.chip} data-testid="vault-status-pill">
                {nextPayout}
              </span>
            )}
          </div>
        )}

        {snapshot.isError && (
          <p className={s.smallCrit} data-testid="vault-card-unreadable">
            {snapshot.error instanceof NoVaultContractError
              ? snapshot.error.message
              : vault == null
                ? 'This vault did not answer. Its figures will show when it does.'
                : 'The latest read did not finish. Showing the figures from the block below.'}
          </p>
        )}

        <dl className={s.figures}>
          <Figure
            label="Asset"
            value={vault?.assetSymbol ?? '-'}
            detail={vault != null && !isDollar ? 'Shown in its own units, not dollars' : null}
            testId="vault-card-asset"
          />
          <Figure
            label="Value of all shares"
            value={formatUnitsWithSymbol(
              vault?.totalAssets,
              vault?.assetDecimals,
              vault?.assetSymbol
            )}
            detail={
              [
                vault != null && isDollar
                  ? formatDollars(vault.totalAssets, vault.assetDecimals)
                  : null,
                entry.kind === 'queued-withdrawal'
                  ? 'Not counting what withdrawals already requested are owed.'
                  : null,
              ]
                .filter((part) => part != null)
                .join(' ') || null
            }
            testId="vault-card-tvl"
          />
          <Figure
            label="Rate"
            value={rateText.value}
            detail={rateText.detail}
            testId="vault-card-rate"
          />
          {entry.kind === 'queued-withdrawal' && (
            <Figure
              label="Can pay now"
              value={
                queueTiming.data == null
                  ? queueTiming.isError
                    ? 'did not read'
                    : '-'
                  : `${inAsset(queueTiming.data.freeAssets)} free`
              }
              detail={
                queueTiming.data == null
                  ? null
                  : `${inAsset(queueTiming.data.owedToQueue)} is owed to withdrawals already waiting.`
              }
              testId="vault-card-free-to-pay"
            />
          )}
          <Figure
            label="Your position"
            value={position}
            detail={positionDetail}
            testId="vault-card-position"
          />
        </dl>

        <p className={s.note} data-testid="vault-card-description">
          {entry.description}
        </p>
        <span className={`${s.mono} ${s.small}`} title={entry.address}>
          vault {truncateAddress(entry.address)}
          {vault != null && ` · read at block ${vault.blockNumber.toLocaleString('en')}`}
        </span>
      </Link>
      {entry.link != null && (
        <a
          href={entry.link}
          target="_blank"
          rel="noopener noreferrer"
          className={s.small}
          data-testid="vault-card-link"
        >
          About this vault
        </a>
      )}
    </article>
  );
}
