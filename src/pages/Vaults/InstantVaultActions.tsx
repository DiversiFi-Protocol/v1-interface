import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';

import type { VaultEntry } from '@/constants/vaults';

import type { VaultSnapshot } from '@/hooks/Vaults/useVaults';

import { redeemStep, withdrawStep } from '@/lib/vaults/kindSteps';
import type { VaultStepContext } from '@/lib/vaults/steps';
import { getVaultFlow, subscribeToVaultFlows, vaultFlowKey } from '@/lib/vaults/transactionFlows';

import InstantDepositForm from './InstantDepositForm';
import VaultActionForm from './VaultActionForm';
import { useStepContext } from './useStepContext';
import { noAssetRefusal } from './vaultFormWords';
import s from './vaults.module.css';

/*
 * The actions of an instant (`erc4626`) vault, ported from v2-interface's `pages/Vaults/VaultPage.tsx`. Neither
 * ERC-4626 call carries a minimum or a maximum, so a deposit or withdrawal is priced at the share price of the block
 * it lands in, not at the quote on screen, and each form says so.
 *
 * Plain version: put money in or take it out straight away.
 */

/** What an instant withdrawal's amount is typed in: shares to hand back, or the asset to get. */
type WithdrawMode = 'shares' | 'assets';

/**
 * A withdrawal typed either as shares to hand back (`redeem`) or as an exact amount of the asset to get back
 * (`withdraw`, bounded by `maxWithdraw`). Each mode is its own form and flow, so switching clears the amount typed in
 * the other's units, and the switch is locked while a send runs.
 */
function InstantWithdrawForm({
  entry,
  vault,
  context,
}: {
  entry: VaultEntry;
  vault: VaultSnapshot;
  context: VaultStepContext | null;
}) {
  const sharesFlowKey = vaultFlowKey(entry.address, 'withdraw', context?.account);
  const assetsFlowKey = vaultFlowKey(entry.address, 'withdraw-assets', context?.account);
  const runningMode = useSyncExternalStore(
    subscribeToVaultFlows,
    useCallback((): WithdrawMode | null => {
      if (getVaultFlow(assetsFlowKey)?.status === 'running') return 'assets';
      if (getVaultFlow(sharesFlowKey)?.status === 'running') return 'shares';
      return null;
    }, [assetsFlowKey, sharesFlowKey])
  );
  // The tab a wallet's unfinished flows pick when its keys become known; not re-read as the flows change.
  const startingMode = useMemo((): WithdrawMode | null => {
    const assetsStatus = getVaultFlow(assetsFlowKey)?.status;
    const sharesStatus = getVaultFlow(sharesFlowKey)?.status;
    if (assetsStatus === 'running') return 'assets';
    if (sharesStatus === 'running' || sharesStatus === 'failed') return 'shares';
    return assetsStatus === 'failed' ? 'assets' : null;
  }, [assetsFlowKey, sharesFlowKey]);
  const [choice, setChoice] = useState<{
    account: VaultStepContext['account'] | undefined;
    mode: WithdrawMode;
  } | null>(null);
  const chosenMode =
    (choice != null && choice.account === context?.account ? choice.mode : startingMode) ??
    choice?.mode ??
    'shares';
  const mode = runningMode ?? chosenMode;

  const modeSwitch = (busy: boolean) => (
    <div
      className={s.modeSwitch}
      role="group"
      aria-label="Withdraw by"
      data-testid="vault-withdraw-mode"
    >
      {(
        [
          ['shares', `${vault.symbol} shares`],
          ['assets', `Amount of ${vault.assetSymbol}`],
        ] as const
      ).map(([value, label]) => (
        <button
          key={value}
          type="button"
          aria-pressed={mode === value}
          disabled={busy || runningMode != null}
          onClick={() => setChoice({ account: context?.account, mode: value })}
        >
          {label}
        </button>
      ))}
    </div>
  );
  const title = `Withdraw ${vault.assetSymbol}`;

  return mode === 'shares' ? (
    <VaultActionForm
      key="shares"
      testId="vault-withdraw"
      title={title}
      explanation={`Get ${vault.assetSymbol} for your shares straight away. Priced when it lands, so you may get less ${vault.assetSymbol} than quoted.`}
      actionLabel="Withdraw"
      flowKey={sharesFlowKey}
      tokenSymbol={vault.symbol}
      tokenDecimals={vault.shareDecimals}
      balance={vault.wallet?.shares}
      buildSteps={(shares) => (context == null ? [] : [redeemStep(context, shares)])}
      quote={{
        entry,
        direction: 'withdraw',
        outputDecimals: vault.assetDecimals,
        outputSymbol: vault.assetSymbol,
        label: 'You receive',
        nothingRefusal: noAssetRefusal(vault, false),
      }}
      modeSwitch={modeSwitch}
    />
  ) : (
    <VaultActionForm
      key="assets"
      testId="vault-withdraw"
      title={title}
      explanation={`Get exactly this much ${vault.assetSymbol} straight away. Priced when it lands, so more of your ${vault.symbol} shares may be burned than quoted.`}
      actionLabel="Withdraw"
      flowKey={assetsFlowKey}
      tokenSymbol={vault.assetSymbol}
      tokenDecimals={vault.assetDecimals}
      balance={vault.wallet?.maxWithdrawAssets}
      limit={{
        label: 'You can withdraw up to',
        exceeded: (shownLimit) =>
          `That is more than the ${shownLimit} this vault lets you withdraw now: what your shares are worth after any exit fee, or less where the vault holds less.`,
      }}
      buildSteps={(assets) => (context == null ? [] : [withdrawStep(context, assets)])}
      quote={{
        entry,
        direction: 'withdraw-assets',
        outputDecimals: vault.shareDecimals,
        outputSymbol: vault.symbol,
        label: 'Shares it burns',
        nothingRefusal: `The vault prices this at no ${vault.symbol} shares, so nothing is sent. Enter a larger amount.`,
      }}
      modeSwitch={modeSwitch}
    />
  );
}

export default function InstantVaultActions({
  entry,
  vault,
}: {
  entry: VaultEntry;
  vault: VaultSnapshot;
}) {
  const context = useStepContext(entry, vault);
  return (
    <div className={s.grid2}>
      <InstantDepositForm entry={entry} vault={vault} context={context} />
      <InstantWithdrawForm entry={entry} vault={vault} context={context} />
    </div>
  );
}
