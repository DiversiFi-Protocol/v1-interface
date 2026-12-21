import type { VaultEntry } from '@/constants/vaults';

import { useQueueTiming, type VaultSnapshot } from '@/hooks/Vaults/useVaults';

import { describeWait, formatChainMoment, formatUnitsWithSymbol } from '@/lib/vaults/amounts';
import { claimWithdrawalStep, requestWithdrawalStep } from '@/lib/vaults/kindSteps';
import type { QueueTiming } from '@/lib/vaults/queueTiming';
import type { QueuedWithdrawal } from '@/lib/vaults/requests';
import type { VaultStepContext } from '@/lib/vaults/steps';
import { vaultFlowKey } from '@/lib/vaults/transactionFlows';
import { queuedVaultWithdrawal } from '@/lib/vaults/withdrawalSteps';

import Figure from './Figure';
import InstantDepositForm from './InstantDepositForm';
import Section from './Section';
import VaultActionForm, { VaultClaimButton } from './VaultActionForm';
import WithdrawalSteps from './WithdrawalSteps';
import { useStepContext } from './useStepContext';
import { noAssetRefusal } from './vaultFormWords';
import s from './vaults.module.css';

/*
 * The actions of a queued-withdrawal vault (stRAIL), ported from v2-interface's `pages/Vaults/VaultPage.tsx`: a deposit
 * is instant, and a withdrawal burns the shares for a fixed amount of the asset, which joins a queue paid from the
 * next epoch, or later where staked asset must be unlocked first.
 *
 * Plain version: put money in straight away; to take it out, join a line and collect when your turn comes.
 */

/** When a withdrawal requested now can be paid, and where the vault's asset is, shown before anyone deposits. */
function QueueTimingPanel({ vault, timing }: { vault: VaultSnapshot; timing: QueueTiming }) {
  const amount = (units: bigint) =>
    formatUnitsWithSymbol(units, vault.assetDecimals, vault.assetSymbol);
  return (
    <div className={s.panelPlain} data-testid="vault-queue-timing">
      <p className={s.formTitle}>When a withdrawal can be paid</p>
      <p className={s.note}>
        A withdrawal requested now is payable from the next epoch:{' '}
        <strong data-testid="vault-next-epoch" data-seconds={timing.nextEpochStartsAt.toString()}>
          {formatChainMoment(timing.nextEpochStartsAt)}
        </strong>
        , or up to{' '}
        <strong data-testid="vault-unlock-time">
          {describeWait(Number(timing.unlockSeconds))}
        </strong>{' '}
        later if staked {vault.assetSymbol} must be unlocked.
      </p>
      <dl className={s.figures}>
        <Figure
          label="Free to pay withdrawals"
          value={amount(timing.freeAssets)}
          testId="vault-free-rail"
        />
        <Figure
          label="Owed to waiting withdrawals"
          value={amount(timing.owedToQueue)}
          testId="vault-owed-rail"
        />
        <Figure
          label="Staked with Railgun"
          value={amount(timing.stakedAssets)}
          testId="vault-staked-rail"
        />
        <Figure
          label="Unlocking"
          value={amount(timing.unlockingAssets)}
          testId="vault-unlocking-rail"
        />
      </dl>
    </div>
  );
}

function QueuedWithdrawalRow({
  entry,
  vault,
  context,
  withdrawal,
}: {
  entry: VaultEntry;
  vault: VaultSnapshot;
  context: VaultStepContext;
  withdrawal: QueuedWithdrawal;
}) {
  return (
    <li
      className={s.request}
      data-testid="vault-withdrawal"
      data-request={withdrawal.requestId.toString()}
      data-status={withdrawal.isClaimable ? 'settled' : 'queued'}
    >
      <span className={s.mono} data-testid="vault-withdrawal-assets">
        {formatUnitsWithSymbol(withdrawal.assets, vault.assetDecimals, vault.assetSymbol)}
      </span>
      <span className={s.status} data-testid="vault-withdrawal-status">
        Request #{withdrawal.requestId.toString()}:{' '}
        {withdrawal.isClaimable
          ? 'ready to claim'
          : withdrawal.earliestPayableAt == null
            ? 'in the queue, payable date not read yet'
            : `in the queue, payable from ${formatChainMoment(withdrawal.earliestPayableAt)}`}
      </span>
      {withdrawal.isClaimable && (
        <VaultClaimButton
          testId="vault-claim-withdrawal"
          label={`Claim ${vault.assetSymbol}`}
          flowKey={vaultFlowKey(
            entry.address,
            `claim-withdrawal-${withdrawal.requestId}`,
            context.account
          )}
          steps={[claimWithdrawalStep(context, withdrawal.requestId)]}
        />
      )}
    </li>
  );
}

export default function QueuedWithdrawalActions({
  entry,
  vault,
}: {
  entry: VaultEntry;
  vault: VaultSnapshot;
}) {
  const context = useStepContext(entry, vault);
  const withdrawals =
    vault.requests?.kind === 'queued-withdrawal' ? vault.requests.withdrawals : undefined;
  const timingRead = useQueueTiming(entry);
  const timing = timingRead.data;
  const timingUnread =
    timing == null && timingRead.isError ? 'Couldn’t load the withdrawal timing. Retrying.' : null;

  return (
    <div className={s.section} style={{ gap: 24 }}>
      {timing != null && <QueueTimingPanel vault={vault} timing={timing} />}
      {timingUnread != null && (
        <p className={s.crit} data-testid="vault-queue-timing-error">
          {timingUnread}
        </p>
      )}
      <div className={s.grid2}>
        <InstantDepositForm entry={entry} vault={vault} context={context} />
        <VaultActionForm
          testId="vault-request-withdrawal"
          title={`Request a withdrawal to ${vault.assetSymbol}`}
          explanation={`Your shares are swapped now for a fixed amount of ${vault.assetSymbol}, which you claim here from the next epoch.`}
          actionLabel="Request withdrawal"
          flowKey={vaultFlowKey(entry.address, 'request-withdrawal', context?.account)}
          tokenSymbol={vault.symbol}
          tokenDecimals={vault.shareDecimals}
          balance={vault.wallet?.shares}
          buildSteps={(shares) => (context == null ? [] : [requestWithdrawalStep(context, shares)])}
          quote={{
            entry,
            direction: 'withdraw',
            outputDecimals: vault.assetDecimals,
            outputSymbol: vault.assetSymbol,
            label: 'Fixed at',
            nothingRefusal: noAssetRefusal(vault, false),
          }}
          preview={(_shares, fixedAssets) =>
            timing == null ? (
              timingUnread != null && <p className={s.smallCrit}>{timingUnread}</p>
            ) : (
              <p className={s.small}>
                Payable no earlier than {formatChainMoment(timing.nextEpochStartsAt)}
                {fixedAssets != null && fixedAssets > timing.freeAssets
                  ? `, plus up to ${describeWait(Number(timing.unlockSeconds))} for staked ${vault.assetSymbol} to unlock.`
                  : ', if the vault still holds that much free then.'}
              </p>
            )
          }
        />
      </div>

      <Section label="How a withdrawal works">
        <div data-testid="vault-withdrawal-steps">
          <WithdrawalSteps
            picture={queuedVaultWithdrawal({
              assetSymbol: vault.assetSymbol,
              shareSymbol: vault.symbol,
              timing,
              chainTime: timing?.chainTime,
              withdrawals: withdrawals?.open,
            })}
          />
        </div>
      </Section>

      <Section label="Your withdrawals">
        {context == null ? (
          <p className={s.note}>Connect a wallet to see your withdrawals.</p>
        ) : withdrawals == null ? (
          <p className={s.note} data-testid="vault-requests-loading">
            Reading your withdrawals from the vault.
          </p>
        ) : withdrawals.open.length === 0 ? (
          <p className={s.note} data-testid="vault-withdrawals-none">
            You have no withdrawals waiting.
          </p>
        ) : (
          <ul className={s.requests} data-testid="vault-withdrawals">
            {withdrawals.open.map((withdrawal) => (
              <QueuedWithdrawalRow
                key={withdrawal.requestId.toString()}
                entry={entry}
                vault={vault}
                context={context}
                withdrawal={withdrawal}
              />
            ))}
          </ul>
        )}
        {withdrawals != null && !withdrawals.complete && (
          <p className={s.small}>Some history didn’t load, so a withdrawal may be missing.</p>
        )}
      </Section>
    </div>
  );
}
