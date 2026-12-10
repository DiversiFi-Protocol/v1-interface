import type { VaultEntry } from '@/constants/vaults';

import type { VaultSnapshot } from '@/hooks/Vaults/useVaults';

import { describeWait, formatChainMoment, formatUnitsWithSymbol } from '@/lib/vaults/amounts';
import {
  approvalStep,
  claimDepositStep,
  claimRedeemStep,
  requestDepositStep,
  requestRedeemStep,
} from '@/lib/vaults/kindSteps';
import type { WaitingRequest } from '@/lib/vaults/requests';
import { vaultFlowKey } from '@/lib/vaults/transactionFlows';
import { requestVaultWithdrawal } from '@/lib/vaults/withdrawalSteps';

import Figure from './Figure';
import Section from './Section';
import VaultActionForm, { VaultClaimButton } from './VaultActionForm';
import WithdrawalSteps from './WithdrawalSteps';
import { useStepContext } from './useStepContext';
import { assetApproval, noAssetRefusal, noSharesRefusal } from './vaultFormWords';
import s from './vaults.module.css';

/*
 * The actions of a request-then-claim (`erc7540`) vault, ported from v2-interface's `pages/Vaults/VaultPage.tsx`: both
 * sides are requests the vault settles later at that moment's price, which the wallet then claims. The standard
 * publishes no settlement time, so a ready time is only ever our estimate from the vault list.
 *
 * Plain version: you ask to put money in or take it out, the vault processes it later, and you then collect it here.
 */

/** Time gone by in the largest whole unit that fits, rounded down: "12 minutes", "3 hours". */
const formatElapsed = (seconds: bigint) => {
  const units: [number, string][] = [
    [86_400, 'day'],
    [3_600, 'hour'],
    [60, 'minute'],
  ];
  const total = Number(seconds);
  for (const [size, name] of units) {
    if (total >= size) {
      const count = Math.floor(total / size);
      return `${count} ${name}${count === 1 ? '' : 's'}`;
    }
  }
  return 'under a minute';
};

/**
 * The requests on one side that are still waiting to settle: how much, when each was made by its request event's
 * block, and how long it has waited by the chain's clock. Where the vault list sets a ready estimate, each also says
 * when that estimate puts it ready, or that the estimate has passed.
 */
function WaitingRequestList({
  requests,
  chainTime,
  decimals,
  symbol,
  estimatedReadySeconds,
}: {
  requests: WaitingRequest[];
  chainTime: bigint;
  decimals: number;
  symbol: string;
  estimatedReadySeconds?: number;
}) {
  if (requests.length === 0) return null;
  return (
    <ul className={s.requests}>
      {requests.map((request) => {
        const estimatedReadyAt =
          estimatedReadySeconds == null || request.requestedAt == null
            ? undefined
            : request.requestedAt + BigInt(estimatedReadySeconds);
        return (
          <li
            key={request.requestId.toString()}
            className={s.request}
            data-testid="vault-waiting-request"
            data-requested-at={request.requestedAt?.toString()}
          >
            <span>
              {request.requestId === 0n ? 'Waiting' : `Request #${request.requestId.toString()}`}:{' '}
              <span className={s.mono}>
                {formatUnitsWithSymbol(request.pending, decimals, symbol)}
              </span>
              {request.requestedAt == null
                ? ', requested at a time the vault’s history did not show'
                : `, ${request.requestId === 0n ? 'last requested' : 'requested'} ${formatChainMoment(
                    request.requestedAt
                  )}, waiting ${formatElapsed(
                    chainTime > request.requestedAt ? chainTime - request.requestedAt : 0n
                  )} so far`}
            </span>
            {estimatedReadyAt != null && (
              <span
                className={s.small}
                data-testid="vault-request-ready-estimate"
                data-ready-at={estimatedReadyAt.toString()}
              >
                {chainTime < estimatedReadyAt
                  ? `Our estimate: ready to claim around ${formatChainMoment(estimatedReadyAt)}, ${describeWait(
                      Number(estimatedReadyAt - chainTime)
                    )} from now. Not a promise.`
                  : `Our estimate had it ready by ${formatChainMoment(estimatedReadyAt)}, and the vault has not settled it yet.`}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export default function RequestVaultActions({
  entry,
  vault,
}: {
  entry: VaultEntry;
  vault: VaultSnapshot;
}) {
  const context = useStepContext(entry, vault);
  const waiting = vault.requests?.kind === 'erc7540' ? vault.requests.requests : undefined;
  const readyEstimate =
    entry.estimatedReadySeconds == null
      ? ''
      : ` We estimate a request is ready to claim ${describeWait(entry.estimatedReadySeconds)} after it is made.`;
  const inAsset = (units: bigint) =>
    formatUnitsWithSymbol(units, vault.assetDecimals, vault.assetSymbol);
  const inShares = (units: bigint) =>
    formatUnitsWithSymbol(units, vault.shareDecimals, vault.symbol);

  return (
    <div className={s.section} style={{ gap: 24 }}>
      <div className={s.grid2}>
        <VaultActionForm
          testId="vault-request-deposit"
          title={`Request a deposit of ${vault.assetSymbol}`}
          explanation={`The vault settles this later at that moment’s price, and you then claim the shares here.${readyEstimate}`}
          actionLabel="Request deposit"
          flowKey={vaultFlowKey(entry.address, 'request-deposit', context?.account)}
          tokenSymbol={vault.assetSymbol}
          tokenDecimals={vault.assetDecimals}
          balance={vault.wallet?.assetBalance}
          buildSteps={(assets) =>
            context == null
              ? []
              : [
                  ...((vault.wallet?.assetAllowance ?? 0n) < assets
                    ? [approvalStep(context, vault.asset, assets)]
                    : []),
                  requestDepositStep(context, assets),
                ]
          }
          quote={{
            entry,
            direction: 'deposit',
            outputDecimals: vault.shareDecimals,
            outputSymbol: vault.symbol,
            label: 'Shares',
            nothingRefusal: noSharesRefusal(vault, true),
          }}
          approval={assetApproval(vault)}
        />
        <VaultActionForm
          testId="vault-request-redeem"
          title={`Request a withdrawal to ${vault.assetSymbol}`}
          explanation={`The vault settles this later at that moment’s price, and you then claim the ${vault.assetSymbol} here.${readyEstimate}`}
          actionLabel="Request withdrawal"
          flowKey={vaultFlowKey(entry.address, 'request-redeem', context?.account)}
          tokenSymbol={vault.symbol}
          tokenDecimals={vault.shareDecimals}
          balance={vault.wallet?.shares}
          buildSteps={(shares) => (context == null ? [] : [requestRedeemStep(context, shares)])}
          quote={{
            entry,
            direction: 'withdraw',
            outputDecimals: vault.assetDecimals,
            outputSymbol: vault.assetSymbol,
            label: 'Pays',
            nothingRefusal: noAssetRefusal(vault, true),
          }}
        />
      </div>

      <Section label="How a withdrawal works">
        <div data-testid="vault-withdrawal-steps">
          <WithdrawalSteps
            picture={requestVaultWithdrawal({
              assetSymbol: vault.assetSymbol,
              shareSymbol: vault.symbol,
              estimatedReadySeconds: entry.estimatedReadySeconds,
              hasPending: (waiting?.pendingRedeemShares ?? 0n) > 0n,
              hasClaimable: (waiting?.claimableRedeemShares ?? 0n) > 0n,
            })}
          />
        </div>
      </Section>

      <Section label="Your requests">
        {context == null ? (
          <p className={s.note}>Connect a wallet to see your requests.</p>
        ) : waiting == null ? (
          <p className={s.note} data-testid="vault-requests-loading">
            Reading your requests from the vault.
          </p>
        ) : (
          <div className={s.grid2} data-testid="vault-requests">
            <div className={s.panel} data-testid="vault-deposit-requests">
              <p className={s.formTitle}>Deposits</p>
              <dl className={s.figures}>
                <Figure
                  label="Waiting to settle"
                  value={inAsset(waiting.pendingDepositAssets)}
                  testId="vault-pending-deposit"
                />
                <Figure
                  label="Ready to claim"
                  value={inShares(waiting.claimableDepositShares)}
                  testId="vault-claimable-deposit"
                />
              </dl>
              <WaitingRequestList
                requests={waiting.waitingDeposits}
                chainTime={waiting.chainTime}
                decimals={vault.assetDecimals}
                symbol={vault.assetSymbol}
                estimatedReadySeconds={entry.estimatedReadySeconds}
              />
              {waiting.depositClaimLimited && (
                <p className={s.warn} data-testid="vault-settled-deposit-unavailable">
                  Your settled deposit of {inAsset(waiting.settledDepositAssets)} is still yours but
                  isn’t claimable in full right now.
                </p>
              )}
              {waiting.claimableDepositAssets > 0n && waiting.claimableDepositShares > 0n && (
                <VaultClaimButton
                  testId="vault-claim-deposit"
                  label="Claim shares"
                  flowKey={vaultFlowKey(entry.address, 'claim-deposit', context.account)}
                  steps={[claimDepositStep(context, waiting.claimableDepositAssets)]}
                />
              )}
            </div>
            <div className={s.panel} data-testid="vault-redeem-requests">
              <p className={s.formTitle}>Withdrawals</p>
              <dl className={s.figures}>
                <Figure
                  label="Waiting to settle"
                  value={inShares(waiting.pendingRedeemShares)}
                  testId="vault-pending-redeem"
                />
                <Figure
                  label="Ready to claim"
                  value={inAsset(waiting.claimableRedeemAssets)}
                  testId="vault-claimable-redeem"
                />
              </dl>
              <WaitingRequestList
                requests={waiting.waitingRedeems}
                chainTime={waiting.chainTime}
                decimals={vault.shareDecimals}
                symbol={vault.symbol}
                estimatedReadySeconds={entry.estimatedReadySeconds}
              />
              {waiting.redeemClaimLimited && (
                <p className={s.warn} data-testid="vault-settled-redeem-unavailable">
                  Your settled withdrawal of {inShares(waiting.settledRedeemShares)} is still yours
                  but isn’t claimable in full right now.
                </p>
              )}
              {waiting.claimableRedeemShares > 0n && waiting.claimableRedeemAssets > 0n && (
                <VaultClaimButton
                  testId="vault-claim-redeem"
                  label={`Claim ${vault.assetSymbol}`}
                  flowKey={vaultFlowKey(entry.address, 'claim-redeem', context.account)}
                  steps={[claimRedeemStep(context, waiting.claimableRedeemShares)]}
                />
              )}
            </div>
          </div>
        )}
        {waiting != null && !waiting.complete && (
          <p className={s.small}>Some history didn’t load, so a request may be missing.</p>
        )}
      </Section>
    </div>
  );
}
