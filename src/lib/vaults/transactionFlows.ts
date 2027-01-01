import type { Address, WalletClient } from 'viem';

import type { VaultStep } from './steps';

/**
 * The in-flight state of the vault forms' transactions, held at module scope and not in the form that started them,
 * because a transaction outlives that form. With the state in the component, leaving the vault's page and coming back
 * while a transaction was pending re-enabled its button, so the same withdrawal request could be sent twice, and the
 * standard has no cancel. Ported from v2-interface's `lib/transactionFlows.ts`.
 *
 * Plain version: when you send a transaction, the app writes down "this is in progress" in one place that stays when
 * you leave the page, so the same transaction cannot be sent twice.
 */
export type VaultFlow<Inputs = unknown> = {
  status: 'running' | 'failed' | 'succeeded';
  /** The step running now, or the one that failed. */
  stepIndex: number;
  steps: readonly VaultStep[];
  error?: unknown;
  /** What the form held when the flow started, so a form mounted later can show it. */
  inputs: Inputs;
};

/** The store key for one form at one vault for one wallet, or undefined with no wallet to send from. */
export const vaultFlowKey = (vault: Address, form: string, account: Address | undefined) =>
  account == null ? undefined : `${vault.toLowerCase()}:${form}:${account.toLowerCase()}`;

const flows = new Map<string, VaultFlow>();
const listeners = new Set<() => void>();

const publish = (key: string, flow: VaultFlow | undefined) => {
  if (flow == null) flows.delete(key);
  else flows.set(key, flow);
  listeners.forEach((listener) => listener());
};

export const subscribeToVaultFlows = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const getVaultFlow = <Inputs = unknown>(key: string | undefined) =>
  key == null ? undefined : (flows.get(key) as VaultFlow<Inputs> | undefined);

/**
 * Runs `steps` in order under `key`, unless a flow under that key is already running, in which case nothing is sent.
 * The check and the claim happen in the same synchronous turn, so two quick presses cannot both get through. The
 * wallet is requested only once the flow is claimed; without one, the flow is as it was before.
 */
export const startVaultFlow = async <Inputs>({
  key,
  steps,
  requestWallet,
  inputs,
}: {
  key: string;
  steps: readonly VaultStep[];
  requestWallet: () => Promise<WalletClient | undefined>;
  inputs: Inputs;
}): Promise<VaultFlow<Inputs> | undefined> => {
  const earlier = flows.get(key);
  if (earlier?.status === 'running' || steps.length === 0) return undefined;
  const flow: VaultFlow<Inputs> = { status: 'running', stepIndex: 0, steps, inputs };
  publish(key, flow);
  const signer = await requestWallet();
  if (signer == null) {
    publish(key, earlier);
    return undefined;
  }
  for (const [stepIndex, step] of steps.entries()) {
    publish(key, { ...flow, stepIndex });
    const outcome = await step.execute(signer);
    if (!outcome.success) {
      const failed: VaultFlow<Inputs> = {
        ...flow,
        status: 'failed',
        stepIndex,
        error: outcome.error,
      };
      publish(key, failed);
      return failed;
    }
  }
  const succeeded: VaultFlow<Inputs> = { ...flow, status: 'succeeded', stepIndex: steps.length };
  publish(key, succeeded);
  return succeeded;
};

/** Forgets a finished flow. A running one cannot be forgotten. */
export const dismissVaultFlow = (key: string | undefined) => {
  if (key == null) return;
  const flow = flows.get(key);
  if (flow != null && flow.status !== 'running') publish(key, undefined);
};

/*
 * How many mounted components show each flow's failure. A failure that lands while none does (the page was left) has
 * to be announced some other way.
 */
const failureViewers = new Map<string, number>();

/** Marks the flow under `key` as having its failure on screen, until the returned release runs. */
export const showVaultFlowFailure = (key: string) => {
  failureViewers.set(key, (failureViewers.get(key) ?? 0) + 1);
  return () => {
    const remaining = (failureViewers.get(key) ?? 1) - 1;
    if (remaining > 0) failureViewers.set(key, remaining);
    else failureViewers.delete(key);
  };
};

export const isVaultFlowFailureShown = (key: string) => failureViewers.has(key);
