import type { VaultEntry } from '@/constants/vaults';

import { approvalStep, depositStep } from '@/lib/vaults/kindSteps';
import type { VaultOverview } from '@/lib/vaults/overview';
import type { VaultStepContext } from '@/lib/vaults/steps';
import { vaultFlowKey } from '@/lib/vaults/transactionFlows';

import VaultActionForm from './VaultActionForm';
import { assetApproval, noSharesRefusal } from './vaultFormWords';

/** The deposit form shared by the instant and queued-withdrawal kinds: approve, then deposit. */
export default function InstantDepositForm({
  entry,
  vault,
  context,
}: {
  entry: VaultEntry;
  vault: VaultOverview;
  context: VaultStepContext | null;
}) {
  return (
    <VaultActionForm
      testId="vault-deposit"
      title={`Deposit ${vault.assetSymbol}`}
      explanation={`You get ${vault.symbol} shares straight away. Priced when it lands, so you may get fewer shares than quoted.`}
      actionLabel="Deposit"
      flowKey={vaultFlowKey(entry.address, 'deposit', context?.account)}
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
              depositStep(context, assets),
            ]
      }
      quote={{
        entry,
        direction: 'deposit',
        outputDecimals: vault.shareDecimals,
        outputSymbol: vault.symbol,
        label: 'You receive',
        nothingRefusal: noSharesRefusal(vault, false),
      }}
      approval={assetApproval(vault)}
    />
  );
}
