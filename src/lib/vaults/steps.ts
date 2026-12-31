import { toast } from 'sonner';
import {
  type Abi,
  type Address,
  BaseError,
  ContractFunctionRevertedError,
  ContractFunctionZeroDataError,
  type Hash,
  type PublicClient,
  type WalletClient,
  UserRejectedRequestError,
} from 'viem';

import { chain } from '@/constants/chain';
import type { VaultKind } from '@/constants/vaults';

import { queryClient } from '@/lib/queryClient';
import { transactingRefusalIn } from '@/lib/transacting/refusals';
import {
  TransactionNotConfirmedError,
  waitForTransactionConfirmation,
} from '@/lib/transactionReceipts';

/**
 * The wallet actions of the Vaults section, as steps the forms run one after another. Each step is simulated from
 * the sender right before the wallet is asked, so a refusal is named before anything is signed, sent with gas to
 * spare, followed until it confirms, and then every vault read is refreshed before it reports success, so the next
 * step and the page see the state it left. Ported from v2-interface's `lib/miscVaults/steps.ts` and the helpers it
 * sends through (`sendCheckedContractWrite`, `waitForTransactionConfirmation`, `refreshChainReads`).
 *
 * Plain version: each button on a vault page becomes one or two wallet requests (an approval, then the action), each
 * checked first, then sent, then waited for.
 */

export type VaultStepType =
  | 'approve'
  | 'deposit'
  | 'redeem'
  | 'withdraw'
  | 'request-withdrawal'
  | 'claim-withdrawal'
  | 'request-deposit'
  | 'request-redeem'
  | 'claim-deposit'
  | 'claim-redeem'
  | 'cancel-deposit'
  | 'cancel-redeem'
  | 'claim-returned'
  | 'requeue';

export type VaultStep = {
  type: VaultStepType;
  execute: (signer: WalletClient) => Promise<{ success: boolean; error?: unknown }>;
};

type VaultCall = {
  address: Address;
  abi: Abi;
  functionName: string;
  args: readonly unknown[];
};

/** Every vault read lives under this query-key scope, so one invalidation refreshes them all. */
export const VAULT_QUERY_SCOPE = 'vaults';

/** Refreshes every vault read and waits for the ones on screen to land. */
export const refreshVaultReads = () =>
  queryClient.invalidateQueries({ queryKey: [VAULT_QUERY_SCOPE] });

/**
 * The gas a vault call is sent with: the estimate and a quarter more, because a vault call's gas changes with the
 * second it lands in, so a call estimated in one second and mined in the next could otherwise run out of gas.
 */
const withGasHeadroom = (estimate: bigint) => (estimate * 125n) / 100n;

const returnedNoData = (error: unknown) =>
  error instanceof BaseError &&
  error.walk((cause) => cause instanceof ContractFunctionZeroDataError) != null;

export const stepOf = ({
  type,
  call,
  client,
  account,
  description,
  succeeded,
}: {
  type: VaultStepType;
  call: VaultCall;
  client: PublicClient | undefined;
  account: Address;
  /** Names the transaction in the messages that follow it: "your deposit request". */
  description: string;
  /** Said when it confirms. */
  succeeded: string;
}): VaultStep => ({
  type,
  execute: async (signer: WalletClient) => {
    try {
      if (client == null) throw new Error('No connection to the network.');
      // Simulated first, from the sender, so a refusal is named before the wallet is asked.
      try {
        await client.simulateContract({ ...call, account } as unknown as Parameters<
          PublicClient['simulateContract']
        >[0]);
      } catch (error) {
        // A token such as USDT answers `approve` with no data. The call did not revert, so it passed.
        if (!returnedNoData(error)) throw error;
      }
      const gasEstimate = await client.estimateContractGas({
        ...call,
        account,
      } as unknown as Parameters<PublicClient['estimateContractGas']>[0]);
      let hash: Hash;
      try {
        hash = await signer.writeContract({
          ...call,
          account,
          chain,
          gas: withGasHeadroom(gasEstimate),
        } as unknown as Parameters<WalletClient['writeContract']>[0]);
      } catch (error) {
        if (wasNeverSent(error)) throw error;
        throw new SendOutcomeUnknownError(description, error);
      }
      const receipt = await waitForTransactionConfirmation({ client, hash, description });
      if (receipt.status !== 'success') {
        // Passed its simulation and still reverted: replayed at its block, its refusal is named.
        try {
          await client.simulateContract({
            ...call,
            account,
            blockNumber: receipt.blockNumber,
          } as unknown as Parameters<PublicClient['simulateContract']>[0]);
        } catch (replayRefusal) {
          if (contractRevertName(replayRefusal) != null) throw replayRefusal;
        }
        throw new Error(`${description} reverted`);
      }
      await refreshVaultReads();
      toast.success(succeeded);
      return { success: true };
    } catch (error) {
      return { success: false, error };
    }
  },
});

/** The context every step of one vault is built in. */
export type VaultStepContext = {
  vault: Address;
  kind: VaultKind;
  account: Address;
  client: PublicClient | undefined;
  /** The vault share token's symbol, for the messages. */
  shareSymbol: string;
  assetSymbol: string;
};

/** The custom error a contract refused with, by name, or undefined when the failure was not a named refusal. */
export const contractRevertName = (error: unknown): string | undefined => {
  if (!(error instanceof BaseError)) return undefined;
  const reverted = error.walk((cause) => cause instanceof ContractFunctionRevertedError);
  if (reverted instanceof ContractFunctionRevertedError) return reverted.data?.errorName;
  return undefined;
};

/** True when the person declined the request in their wallet. */
export const isWalletRejection = (error: unknown) => {
  if (
    error instanceof BaseError &&
    error.walk((cause) => cause instanceof UserRejectedRequestError) != null
  ) {
    return true;
  }
  for (
    let cause = error as { code?: number; cause?: unknown } | undefined;
    cause != null;
    cause = cause.cause as typeof cause
  ) {
    if (cause.code === 4001) return true;
  }
  return false;
};

/**
 * True when a failed request to the wallet is known not to have been sent: the person declined it there, or the app
 * refused to pass it on. After any other error the wallet may have sent it all the same.
 */
export const wasNeverSent = (error: unknown) =>
  isWalletRejection(error) || transactingRefusalIn(error) != null;

/**
 * Plain-English sentences for the refusals the vaults' contracts raise, by custom error name: the USD Prime core vault
 * and its screening contracts, and the queued-withdrawal kind's contract (stRAIL). The standard kinds refuse with
 * whatever their own contract says.
 *
 * None may say that nothing was sent: a refusal can follow an approval the wallet already confirmed, or be read from
 * the request's own transaction after it was mined and reverted.
 */
export const VAULT_REFUSAL_SENTENCE: Record<string, string> = {
  NotWhitelisted:
    'This wallet isn’t on the vault’s list of approved addresses, so this didn’t go through.',
  AddressFrozen: 'This wallet is frozen at this vault, so this didn’t go through.',
  DepositsClosed: 'Deposits are switched off at this vault right now, so this didn’t go through.',
  ControllerNotOwner:
    'Checked requests are paid to the wallet that makes them, so this didn’t go through.',
  InvalidConfiguration:
    'The vault can’t read the money it has lent out right now, so it isn’t pricing requests. This didn’t go through; try again later.',
  BelowMinimum:
    'This request is below the vault’s minimum (after the screening fee, for a checked request), so it didn’t go through.',
  FeesExceedRequest: 'This request is worth no more than its fees, so it didn’t go through.',
  RequestNotQueued: 'This request has already moved on, so it can’t be cancelled any more.',
  NotHeadOfQueue: 'Requests are handled in order, and an earlier one comes first.',
  StillFrozen: 'This request’s wallet is still frozen, so it can’t go back in the queue yet.',
  RequestNotFrozen: 'This request isn’t held aside, so there is nothing to send back.',
  UnknownRequest: 'The vault has no such request, so this didn’t go through.',
  InvalidAmount: 'This amount isn’t valid here, so this didn’t go through.',
  Unauthorized: 'This wallet isn’t allowed to do that here, so this didn’t go through.',
  InexactTransfer:
    'The token did not move exactly the amount asked for, so this didn’t go through.',
  ZeroAmount: 'This amount is too small, so this didn’t go through.',
  FirstDepositTooSmall: 'The vault’s first deposit must be larger, so this didn’t go through.',
  WithdrawalNotFunded: 'This withdrawal isn’t payable yet, so this didn’t go through.',
  WithdrawalAlreadyClaimed: 'This withdrawal has already been claimed, so this didn’t go through.',
};

/** A step whose wallet answered with an error other than a refusal: the transaction may have been sent all the same. */
export class SendOutcomeUnknownError extends Error {
  readonly walletError: unknown;

  constructor(description: string, walletError: unknown) {
    super(
      `${description.charAt(0).toUpperCase()}${description.slice(1)} may have been sent, so check your wallet before you try again.`
    );
    this.name = 'SendOutcomeUnknownError';
    this.walletError = walletError;
  }
}

/**
 * True when a failed step may still have happened: its wallet's answer was lost, or the transaction was replaced or
 * could not be followed. A form must then not offer the same request again as if nothing was sent. A refusal before
 * or in the wallet, a cancellation and a revert are known failures.
 */
export const mayHaveBeenSent = (error: unknown) =>
  error instanceof SendOutcomeUnknownError ||
  (error instanceof TransactionNotConfirmedError && error.reason !== 'cancelled');

/** A failed vault transaction, in the sentence written for it. */
export const vaultFailureMessage = (error: unknown) => {
  if (error instanceof TransactionNotConfirmedError || error instanceof SendOutcomeUnknownError) {
    return error.message;
  }
  if (isWalletRejection(error))
    return 'You declined the request in your wallet, so nothing was sent.';
  const appRefusal = transactingRefusalIn(error);
  if (appRefusal != null) return appRefusal.shortMessage;
  const refusal = contractRevertName(error);
  if (refusal != null) {
    return (
      VAULT_REFUSAL_SENTENCE[refusal] ?? `The contract refused it (${refusal}), so nothing changed.`
    );
  }
  return 'That didn’t go through. Nothing changed; you can try again.';
};
