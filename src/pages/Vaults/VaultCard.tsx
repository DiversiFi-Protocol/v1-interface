import { Link } from 'react-router-dom';
import { useAccount } from 'wagmi';

import { vaultPagePath } from '@/constants/routes';
import type { VaultEntry } from '@/constants/vaults';

import { useMeasuredRate, useVaultSnapshot } from '@/hooks/Vaults/useVaults';
import { waitingPosition } from '@/hooks/Vaults/waitingPosition';

import { truncateAddress } from '@/lib/addressUtils';
import { VAULT_ADAPTERS } from '@/lib/vaults/adapters';
import { formatDollars, formatUnitsWithSymbol } from '@/lib/vaults/amounts';
import { NoVaultContractError } from '@/lib/vaults/overview';

import Figure from './Figure';
import { describeRate, isDollarAsset } from './vaultFigures';
import s from './vaults.module.css';

/**
 * One vault at a glance: its name and share symbol, its asset, how money goes in and out, how much its shares are
 * worth in its asset's own units (and in dollars only where the asset has a real price), its measured rate, the
 * wallet's position, and its reviewed description. The whole card opens the vault's page. Ported from v2-interface's
 * `pages/Vaults/VaultCard.tsx` (the request-then-claim branch).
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
  const { waiting, mayLeaveSomeOut } = waitingPosition(vault?.requests);
  const adapter = VAULT_ADAPTERS[entry.kind];
  const rateText = describeRate(rate.data, rate.isError);

  const wallet = vault?.wallet;
  const inAsset = (units: bigint) =>
    formatUnitsWithSymbol(units, vault?.assetDecimals, vault?.assetSymbol);
  const inShares = (units: bigint) =>
    formatUnitsWithSymbol(units, vault?.shareDecimals, vault?.symbol);
  const heldShares =
    wallet == null || wallet.shares === 0n
      ? null
      : `${inShares(wallet.shares)} ≈ ${inAsset(wallet.sharesInAssets)}`;
  const position = !isConnected
    ? 'Connect a wallet'
    : wallet == null || mayLeaveSomeOut
      ? 'Unavailable'
      : waiting != null
        ? `≈ ${inAsset(wallet.sharesInAssets + waiting.inAssets)}`
        : (heldShares ?? 'None');
  const waitingLines =
    waiting == null
      ? []
      : [
          heldShares != null && `In your wallet: ${heldShares}`,
          waiting.pendingRedeemShares > 0n &&
            `Withdrawal waiting to settle: ${inShares(waiting.pendingRedeemShares)} ≈ ${inAsset(waiting.pendingRedeemSharesInAssets)}`,
          waiting.claimableRedeemAssets > 0n &&
            `Withdrawal ready to claim: ${inAsset(waiting.claimableRedeemAssets)}`,
          waiting.pendingDepositAssets > 0n &&
            `Deposit waiting to settle: ${inAsset(waiting.pendingDepositAssets)}`,
          waiting.claimableDepositShares > 0n &&
            `Deposit ready to claim: ${inShares(waiting.claimableDepositShares)} ≈ ${inAsset(waiting.claimableDepositSharesInAssets)}`,
          waiting.returnedAssets > 0n &&
            `Returned to you, ready to collect: ${inAsset(waiting.returnedAssets)}`,
        ].filter((line): line is string => typeof line === 'string');
  const leftOutNote =
    mayLeaveSomeOut && wallet != null
      ? 'Only your most recent requests are read, so this may leave some out.'
      : null;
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
              vault != null && isDollar
                ? formatDollars(vault.totalAssets, vault.assetDecimals)
                : null
            }
            testId="vault-card-tvl"
          />
          <Figure
            label="Rate"
            value={rateText.value}
            detail={rateText.detail}
            testId="vault-card-rate"
          />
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
