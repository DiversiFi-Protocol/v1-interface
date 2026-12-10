import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { toast } from 'sonner';
import type { WalletClient } from 'viem';

import { type VaultStep, vaultFailureMessage } from '@/lib/vaults/steps';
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
 * is announced in a toast. Ported from v2-interface's `hooks/useTransactionFlow.ts`.
 *
 * Plain version: the button stays locked while its transaction is on the way, even if you leave the page and come
 * back, and a failure is always said somewhere.
 */
export function useVaultFlow<Inputs = undefined>({
  flowKey,
  actionLabel,
  onSucceeded,
}: {
  flowKey: string | undefined;
  /** Names the action in the toast for a failure nothing on screen shows. */
  actionLabel: string;
  onSucceeded?: () => void;
}) {
  const snapshot = useCallback(() => getVaultFlow<Inputs>(flowKey), [flowKey]);
  const flow = useSyncExternalStore(subscribeToVaultFlows, snapshot, snapshot);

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
    async (steps: readonly VaultStep[], signer: WalletClient, inputs: Inputs) => {
      if (flowKey == null) return;
      const finished = await startVaultFlow({ key: flowKey, steps, signer, inputs });
      if (finished?.status === 'failed' && !isVaultFlowFailureShown(flowKey)) {
        toast.error(`${actionLabel} did not go through`, {
          description: vaultFailureMessage(finished.error),
        });
      }
    },
    [flowKey, actionLabel]
  );

  return {
    /** What the form held when the running or failed flow started. */
    inputs: flow?.status === 'succeeded' ? undefined : flow?.inputs,
    isRunning: flow?.status === 'running',
    hasSucceeded: flow?.status === 'succeeded' || succeededSinceCleared,
    failure: flow?.status === 'failed' ? flow.error : undefined,
    start,
    clearSucceeded: useCallback(() => setSucceededSinceCleared(false), []),
    dismissFailure: useCallback(() => {
      if (getVaultFlow(flowKey)?.status === 'failed') dismissVaultFlow(flowKey);
    }, [flowKey]),
  };
}
