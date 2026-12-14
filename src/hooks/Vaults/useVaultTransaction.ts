import { useCallback, useRef, useState } from 'react';

import type { WalletClient } from 'viem';
import { useAccount, useSwitchChain } from 'wagmi';

import { chain } from '@/constants/chain';

import type { VaultStep } from '@/lib/vaults/steps';

/**
 * Runs one vault action's steps in order (an approval, then the request), each only after the one before it
 * confirmed, and stops at the first that fails, keeping its error for the form to say. `start` resolves to the step that
 * failed, by its index, and its error, so a form whose action sends more than one request can say which were sent;
 * undefined when every step went through or nothing ran. A second press while a run is in flight does nothing, so the wallet is never
 * asked twice. This is the part of v2-interface's `useTransactionFlow` the Vaults section uses.
 *
 * Plain version: pressing a vault button asks the wallet for each step in turn, and if one step fails it stops and
 * says why.
 */
export function useVaultTransaction({ onSucceeded }: { onSucceeded?: () => void } = {}) {
  const [isRunning, setIsRunning] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const [hasSucceeded, setHasSucceeded] = useState(false);
  const running = useRef(false);
  const succeededCallback = useRef(onSucceeded);
  succeededCallback.current = onSucceeded;

  const start = useCallback(async (steps: VaultStep[], signer: WalletClient) => {
    if (running.current || steps.length === 0) return undefined;
    running.current = true;
    setIsRunning(true);
    setFailure(undefined);
    setHasSucceeded(false);
    try {
      for (const [index, step] of steps.entries()) {
        const result = await step.execute(signer);
        if (!result.success) {
          const error = result.error ?? new Error('The step did not go through.');
          setFailure(error);
          return { step: index, error };
        }
      }
      setHasSucceeded(true);
      succeededCallback.current?.();
      return undefined;
    } finally {
      running.current = false;
      setIsRunning(false);
    }
  }, []);

  return {
    isRunning,
    failure,
    hasSucceeded,
    start,
    dismissFailure: useCallback(() => setFailure(undefined), []),
    clearSucceeded: useCallback(() => setHasSucceeded(false), []),
  };
}

/** Whether the connected wallet is on another network than the app's, and a way to switch it. */
export function useWalletNetwork() {
  const { isConnected, chainId } = useAccount();
  const { switchChain, isPending } = useSwitchChain();
  return {
    isWrongNetwork: isConnected && chainId !== chain.id,
    isSwitching: isPending,
    appChainName: chain.name,
    switchToAppChain: () => switchChain({ chainId: chain.id }),
  };
}
