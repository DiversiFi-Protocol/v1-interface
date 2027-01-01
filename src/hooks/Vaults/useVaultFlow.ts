import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { toast } from 'sonner';

import { useTransactingWallet } from '@/hooks/useTransactingWallet';

import { placeRefusalIn } from '@/lib/transacting/refusals';
import { mayHaveBeenSent, type VaultStep, vaultFailureMessage } from '@/lib/vaults/steps';
import {
  dismissVaultFlow,
  getVaultFlow,
  isVaultFlowFailureShown,
  showVaultFlowFailure,
  startVaultFlow,
  subscribeToVaultFlows,
} from '@/lib/vaults/transactionFlows';

/**
 * A component's view of the vault transaction flow stored under `flowKey` (`lib/vaults/transactionFlows.ts`), and the
 * controls for it. `onSucceeded` runs in whichever component is mounted when the flow is seen to have succeeded, and
 * the flow is then forgotten. A failure stays until it is dismissed; one that lands while no component is showing it
 * is announced in a toast, which says the action was not confirmed rather than that it failed when it may have been
 * sent (`mayHaveBeenSent`). Ported from v2-interface's `hooks/useTransactionFlow.ts`.
 *
 * Plain version: the button stays locked while its transaction is on the way, even if you leave the page and come
 * back, and a failure is always said somewhere.
 */
export function useVaultFlow<Inputs = undefined>({
  flowKey,
  actionLabel,
  onSucceeded,
  forgetsFinished = false,
}: {
  flowKey: string | undefined;
  /** Names the action in the toast for a failure nothing on screen shows. */
  actionLabel: string;
  onSucceeded?: () => void;
  /** Leaves out and forgets a flow that no longer runs, for a form that holds something newer than what it sent. */
  forgetsFinished?: boolean;
}) {
  const snapshot = useCallback(() => getVaultFlow<Inputs>(flowKey), [flowKey]);
  const stored = useSyncExternalStore(subscribeToVaultFlows, snapshot, snapshot);
  const isForgotten = forgetsFinished && stored != null && stored.status !== 'running';
  const flow = isForgotten ? undefined : stored;
  useEffect(() => {
    if (isForgotten) dismissVaultFlow(flowKey);
  }, [isForgotten, flowKey]);
  const { isWalletReady, refusal, requestWallet } = useTransactingWallet();

  const succeededCallback = useRef(onSucceeded);
  succeededCallback.current = onSucceeded;

  /*
   * Kept after the flow is forgotten: the balance an amount was checked against has been spent by the send itself,
   * so without this a form said "more than you hold" beside its own success.
   */
  const [succeededSinceCleared, setSucceededSinceCleared] = useState(false);
  useEffect(() => {
    if (flow?.status !== 'succeeded') return;
    setSucceededSinceCleared(true);
    dismissVaultFlow(flowKey);
    succeededCallback.current?.();
  }, [flow, flowKey]);

  useEffect(() => (flowKey == null ? undefined : showVaultFlowFailure(flowKey)), [flowKey]);

  const start = useCallback(
    async (steps: readonly VaultStep[], inputs: Inputs) => {
      if (flowKey == null) return;
      const finished = await startVaultFlow({ key: flowKey, steps, requestWallet, inputs });
      if (finished?.status === 'failed' && !isVaultFlowFailureShown(flowKey)) {
        const title = mayHaveBeenSent(finished.error)
          ? `${actionLabel} was not confirmed`
          : `${actionLabel} did not go through`;
        toast.error(title, {
          description: vaultFailureMessage(finished.error),
        });
      }
    },
    [flowKey, actionLabel, requestWallet]
  );

  const isRunning = flow?.status === 'running' || flow?.status === 'succeeded';

  return {
    /** What the form held when the running or failed flow started. */
    inputs: flow?.status === 'succeeded' ? undefined : flow?.inputs,
    /** True while the flow runs, and in a render that sees it succeed before `onSucceeded` has run: the form still
     *  holds what was just sent, so nothing can be sent again from it. */
    isRunning,
    hasSucceeded: flow?.status === 'succeeded' || succeededSinceCleared,
    failure: flow?.status === 'failed' ? flow.error : undefined,
    /** Which step of the failed flow failed, by its index, and how many steps it had. */
    failedStep:
      flow?.status === 'failed' ? { index: flow.stepIndex, of: flow.steps.length } : undefined,
    /** Whether a wallet is connected that may be asked to send. */
    isWalletReady,
    /** Why nobody may start this from where the visitor is. Left out while it runs, so the form goes on saying it does. */
    placeRefusal: isRunning ? undefined : placeRefusalIn(refusal),
    /** Runs the steps, once the account may transact (`useTransactingWallet`). */
    start,
    clearSucceeded: useCallback(() => setSucceededSinceCleared(false), []),
    dismissFailure: useCallback(() => {
      if (getVaultFlow(flowKey)?.status === 'failed') dismissVaultFlow(flowKey);
    }, [flowKey]),
  };
}
