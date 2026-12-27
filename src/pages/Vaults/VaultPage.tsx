import InfoTip from '@/design/InfoTip';
import { useParams } from 'react-router-dom';
import { hardhat } from 'viem/chains';
import { useAccount } from 'wagmi';

import { chain } from '@/constants/chain';
import { LISTED_VAULTS } from '@/constants/vaults';

import { useShareValueHistory, useUsdPrimeOutlook } from '@/hooks/Vaults/useUsdPrimeOutlook';
import {
  findListedVault,
  useMeasuredRate,
  useProjectedRate,
  useQueueTiming,
  useVaultSnapshot,
} from '@/hooks/Vaults/useVaults';

import {
  formatDollars,
  formatSharePrice,
  formatUnitsWithSymbol,
  USD_PRIME_SHARE_PRICE_DECIMALS,
} from '@/lib/vaults/amounts';
import { NoVaultContractError } from '@/lib/vaults/overview';

import Figure from './Figure';
import InstantVaultActions from './InstantVaultActions';
import QueuedWithdrawalActions from './QueuedWithdrawalActions';
import RequestVaultActions from './RequestVaultActions';
import UsdPrimeVaultActions, { UsdPrimeVaultInfo } from './UsdPrimeVaultActions';
import UsdPrimeWarning from './UsdPrimeWarning';
import { describeLossWarning } from './usdPrimeWarningWords';
import {
  describeProjectedRate,
  describeRate,
  describeUsdPrimeDeposits,
  describeUsdPrimeRate,
  isDollarAsset,
} from './vaultFigures';
import s from './vaults.module.css';

/**
 * One listed vault's page, at `/vaults/<vault address>`: its figures, its reviewed description (USD Prime's page shows
 * none on the devnet), and the actions its kind has. A vault the list does not name is refused rather than read, so a link can never put an arbitrary
 * contract's buttons on the page. Ported from v2-interface's `pages/Vaults/VaultPage.tsx`, without the history
 * indexer's share-price history and activity table.
 *
 * Plain version: the page for one vault, where you put money in and take it out the way that vault works.
 */
export default function VaultPage() {
  const { vaultAddress } = useParams();
  const entry = findListedVault(LISTED_VAULTS, vaultAddress);
  const snapshot = useVaultSnapshot(entry);
  const vault = snapshot.data;
  const { address: account } = useAccount();
  // A vault with a lens shows its projected rate here instead of a measured one.
  const rate = useMeasuredRate(entry?.lens == null ? entry : undefined, vault);
  const shareValueHistory = useShareValueHistory(vault, entry?.lens == null);
  const { rate: projectedRate, isUpdating } = useProjectedRate(entry, vault?.blockNumber);
  const isDollar = isDollarAsset(vault?.asset);
  // What withdrawals already requested are owed, which a queued-withdrawal vault's total leaves out.
  const queueTiming = useQueueTiming(entry).data;
  const usdPrimeState = vault?.requests?.kind === 'usd-prime' ? vault.requests.usdPrime : undefined;
  const usdPrimeDeposits = vault == null ? undefined : describeUsdPrimeDeposits(vault);
  const outlook = useUsdPrimeOutlook(vault, snapshot.isError);
  const lossWarning = outlook == null ? undefined : describeLossWarning(outlook);
  // Until this block's answer lands, a page with no warning on it has not said that there is none.
  const isOutlookUpdating = outlook === undefined || outlook?.isUpdating === true;

  // On public networks USD Prime's page keeps its description, in the project owner's words.
  const isDescriptionHidden = entry?.kind === 'usd-prime' && chain.id === hardhat.id;

  if (entry == null) {
    return (
      <main className={s.main}>
        <div className={s.panel} data-testid="unknown-vault">
          <p className={s.crit}>This link names a vault that is not listed on this network.</p>
          <p className={s.small} style={{ overflowWrap: 'anywhere' }}>
            No listed vault has the address <span className={s.mono}>{vaultAddress}</span>.
          </p>
        </div>
      </main>
    );
  }

  const rateText =
    entry.kind === 'usd-prime'
      ? describeUsdPrimeRate(rate.data, rate.isError, shareValueHistory)
      : describeRate(rate.data, rate.isError);
  const projected = entry.lens == null ? undefined : describeProjectedRate(projectedRate);
  // While the lens cannot read Aave's balance or rate, the total and the rates are marked partial. Each tag follows the
  // block of its own figure: a rate kept from the block before carries that block's, and says nothing about this
  // block's total, which the snapshot's own balance read does.
  const isBalanceUnreadable = entry.lens != null && usdPrimeState?.venueUnreadable === true;
  const isRatePartial = projectedRate?.isPartial === true;
  const isTotalPartial = isBalanceUnreadable || (!isUpdating && isRatePartial);
  const marked = (value: string, isPartial: boolean) =>
    isPartial ? (
      <>
        {value} <span className={s.partialTag}>partial</span>
      </>
    ) : (
      value
    );

  return (
    <main className={s.main} data-testid="vault-page" data-vault={entry.address.toLowerCase()}>
      <div className={s.section} style={{ gap: 8 }}>
        <h1 className={s.title} data-testid="vault-page-name">
          {vault?.name ?? 'vault'}
          {vault != null && (
            <>
              {' '}
              <span className={s.symbol}>{vault.symbol}</span>
            </>
          )}
        </h1>
        <dl className={s.addresses}>
          <div>
            <dt>{vault?.shareIsVault ? 'Vault and share' : 'Vault'}</dt>
            <dd data-testid="vault-page-address">{entry.address}</dd>
          </div>
          {vault != null && !vault.shareIsVault && (
            <div>
              <dt>Share</dt>
              <dd data-testid="vault-page-share-address">{vault.shareToken}</dd>
            </div>
          )}
        </dl>
      </div>

      {!isDescriptionHidden && (
        <div className={s.panelPlain}>
          <p className={s.noteFg} data-testid="vault-page-description">
            {entry.description}
          </p>
          {entry.link != null && (
            <a href={entry.link} target="_blank" rel="noopener noreferrer" className={s.small}>
              About this vault
            </a>
          )}
        </div>
      )}

      {snapshot.isError && (
        <p className={s.crit} data-testid="vault-page-unreadable">
          {snapshot.error instanceof NoVaultContractError
            ? snapshot.error.message
            : vault == null
              ? 'This vault did not answer. Its figures and actions will show when it does.'
              : 'The latest read did not finish. Showing the figures from the block below.'}
        </p>
      )}
      {vault == null ? (
        !snapshot.isError && (
          <p className={s.note} data-testid="vault-page-loading">
            Reading the vault…
          </p>
        )
      ) : (
        <>
          <div className={s.panel} data-testid="vault-info">
            <div className="rail">
              <span>VAULT INFO</span>
              <span>
                {entry.kind === 'usd-prime' && isOutlookUpdating && (
                  <span className={s.updatingTag} data-testid="vault-outlook-updating">
                    updating
                  </span>
                )}{' '}
                <span data-testid="vault-snapshot-block">
                  BLOCK {vault.blockNumber.toLocaleString('en')}
                </span>
              </span>
            </div>
            {outlook !== undefined && (
              <UsdPrimeWarning
                warning={lossWarning}
                outlook={outlook == null || outlook.hasFailed ? null : outlook.outlook}
                isUpdating={isOutlookUpdating}
              />
            )}
            <dl className={`${s.figures} ${s.infoFigures}`}>
              <Figure
                label="Asset"
                value={vault.assetSymbol}
                detail={`Share: ${vault.symbol}`}
                testId="vault-page-asset"
              />
              <Figure
                label="Total deposits"
                value={marked(
                  formatUnitsWithSymbol(vault.totalAssets, vault.assetDecimals, vault.assetSymbol),
                  isTotalPartial
                )}
                detail={
                  [
                    isDollar ? formatDollars(vault.totalAssets, vault.assetDecimals) : null,
                    entry.kind !== 'queued-withdrawal'
                      ? null
                      : queueTiming == null
                        ? 'Not counting what queued withdrawals are owed.'
                        : `Not counting the ${formatUnitsWithSymbol(queueTiming.owedToQueue, vault.assetDecimals, vault.assetSymbol)} owed to queued withdrawals.`,
                  ]
                    .filter((part) => part != null)
                    .join(' ') || null
                }
                testId="vault-page-tvl"
              />
              <Figure
                label="Share value"
                value={formatSharePrice(
                  vault.assetsPerShare,
                  vault.assetDecimals,
                  vault.assetSymbol,
                  entry.kind === 'usd-prime' ? USD_PRIME_SHARE_PRICE_DECIMALS : undefined
                )}
                testId="vault-page-share-price"
              />
              {projected == null ? (
                <Figure
                  label={rateText.isChange ? `${rateText.days}-day change` : 'Rate'}
                  value={rateText.value}
                  detail={rateText.detail}
                  testId="vault-page-rate"
                />
              ) : (
                <Figure
                  label={
                    <span className={s.labelWithTip}>
                      Projected rate
                      <InfoTip label="About the projected rate" testId="vault-page-rate-info">
                        <span>
                          Projected from today’s investments and their rates. Late borrowers count
                          at 0%.
                        </span>
                        {projected.beforeFee != null && (
                          <span>
                            Before the performance fee: {projected.beforeFee}
                            {isRatePartial && ' (partial)'}.
                          </span>
                        )}
                        {isRatePartial && (
                          <span>
                            Partial: Aave could not be read, so the{' '}
                            {isTotalPartial ? 'total and rates' : 'rates'} may be off.
                          </span>
                        )}
                      </InfoTip>
                    </span>
                  }
                  value={
                    <>
                      {marked(projected.value, isRatePartial)}
                      {isUpdating && (
                        <>
                          {' '}
                          <span className={s.updatingTag}>updating</span>
                        </>
                      )}
                    </>
                  }
                  testId="vault-page-rate"
                />
              )}
              <Figure
                label="Your deposits"
                value={
                  vault.wallet == null
                    ? account == null
                      ? 'Connect a wallet'
                      : '-'
                    : (usdPrimeDeposits?.value ??
                      formatUnitsWithSymbol(
                        vault.wallet.sharesInAssets,
                        vault.assetDecimals,
                        vault.assetSymbol
                      ))
                }
                detail={
                  usdPrimeDeposits?.detail == null ? undefined : (
                    <span data-testid="vault-page-position-detail">{usdPrimeDeposits.detail}</span>
                  )
                }
                testId="vault-page-position"
              />
            </dl>
            {usdPrimeState != null && (
              <UsdPrimeVaultInfo
                entry={entry}
                vault={vault}
                state={usdPrimeState}
                outlook={outlook}
                warning={lossWarning}
              />
            )}
          </div>

          {entry.kind === 'usd-prime' ? (
            <UsdPrimeVaultActions entry={entry} vault={vault} />
          ) : entry.kind === 'erc4626' ? (
            <InstantVaultActions entry={entry} vault={vault} />
          ) : entry.kind === 'erc7540' ? (
            <RequestVaultActions entry={entry} vault={vault} />
          ) : (
            <QueuedWithdrawalActions entry={entry} vault={vault} />
          )}
        </>
      )}
    </main>
  );
}
