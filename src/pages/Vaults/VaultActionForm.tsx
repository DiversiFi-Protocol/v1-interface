import { type ReactNode, useCallback, useEffect, useState } from 'react';

import PlaceRefusedButton from '@/design/PlaceRefusedButton';
import { formatUnits, maxUint256, parseUnits } from 'viem';
import { useAccount } from 'wagmi';

import type { VaultEntry } from '@/constants/vaults';

import { useVaultFlow } from '@/hooks/Vaults/useVaultFlow';
import { type VaultQuoteDirection, useVaultQuote } from '@/hooks/Vaults/useVaultQuote';
import { useWalletNetwork } from '@/hooks/Vaults/useWalletNetwork';

import {
  amountAgainstHeld,
  formatHeldAmount,
  formatUnitsWithSymbol,
  parseAmountInput,
} from '@/lib/vaults/amounts';
import { type VaultStep, vaultFailureMessage } from '@/lib/vaults/steps';

import AmountReading from './AmountReading';
import s from './vaults.module.css';

/*
 * The amount form of the `erc4626`, `erc7540` and `queued-withdrawal` vault pages, ported from v2-interface's
 * `pages/Vaults/VaultActionForm.tsx` with the same rules, words and test ids, drawn in the DiversiFi app design.
 *
 * Plain version: a box to type an amount into and a button that sends it, which cannot be pressed twice while the
 * first send is still going.
 */

/** What the typed amount comes to at the vault, and what to say when it comes to nothing. */
export type VaultFormQuote = {
  entry: VaultEntry;
  direction: VaultQuoteDirection;
  outputDecimals: number;
  outputSymbol: string;
  /** The quote line's label: "You receive", "Shares", "Fixed at", "Shares it burns". */
  label: string;
  /** Why an amount that comes to nothing is not sent, said in place of the button. */
  nothingRefusal: string;
};

/** The asset approval a form's deposit may need, for saying so before the wallet is asked. */
export type VaultFormApproval = {
  symbol: string;
  decimals: number;
  /** What the wallet has already approved the vault to take. */
  allowance: bigint | undefined;
};

/** How a form words its `balance` when that is a limit other than the wallet's balance of the token typed. */
export type VaultFormLimit = {
  /** Said before the limit beside the field: "You can withdraw up to". */
  label: string;
  /** Why an amount above the limit is not sent, given the limit as the page prints it. */
  exceeded: (shownLimit: string) => string;
};

/** An allowance this large is an unlimited approval, whatever was spent from it since. */
const UNLIMITED_ALLOWANCE = maxUint256 / 2n;

export default function VaultActionForm({
  testId,
  title,
  explanation,
  actionLabel,
  flowKey,
  tokenSymbol,
  tokenDecimals,
  balance,
  buildSteps,
  quote: quoteSpec,
  preview,
  approval,
  limit,
  modeSwitch,
}: {
  testId: string;
  title: string;
  explanation: ReactNode;
  actionLabel: string;
  flowKey: string | undefined;
  /**
   * The token the amount is typed in, and the most the field may take: the wallet's balance of it, or the limit
   * `limit` words. An amount above it is refused before anything is sent.
   */
  tokenSymbol: string;
  tokenDecimals: number;
  balance: bigint | undefined;
  /** The steps for `amount`, in the token's smallest unit: an approval first where one is needed. */
  buildSteps: (amount: bigint) => VaultStep[];
  quote: VaultFormQuote;
  /** More about the typed amount, under its quote, with the quote once it has read. */
  preview?: (amount: bigint, quote: bigint | undefined) => ReactNode;
  approval?: VaultFormApproval;
  limit?: VaultFormLimit;
  /** A choice of what the amount is typed in, under the explanation; locked while a send runs. */
  modeSwitch?: (busy: boolean) => ReactNode;
}) {
  const [amount, setAmount] = useState('');
  const { address } = useAccount();
  const network = useWalletNetwork();

  const typed = parseAmountInput(amount, tokenDecimals, tokenSymbol);
  // The balance or limit as shown means all of it, as Max does, so typing it sends the exact figure.
  const againstHeld = amountAgainstHeld({
    amount: typed.amount,
    held: balance,
    decimals: tokenDecimals,
    symbol: tokenSymbol,
  });
  let parsed: bigint | undefined;
  try {
    parsed = againstHeld.amount === '' ? undefined : parseUnits(againstHeld.amount, tokenDecimals);
  } catch {
    parsed = undefined;
  }
  const units = parsed != null && parsed > 0n ? parsed : undefined;
  const quote = useVaultQuote(quoteSpec.entry, quoteSpec.direction, units);

  const clear = useCallback(() => setAmount(''), []);
  const flow = useVaultFlow<{ amount: string }>({ flowKey, actionLabel, onSucceeded: clear });
  const busy = flow.isRunning;
  const shownBalance = balance == null ? '-' : formatHeldAmount(balance, tokenDecimals);

  // A form mounted while its transaction is pending or failed shows the amount it is for.
  const flowAmount = flow.inputs?.amount;
  useEffect(() => {
    if (flowAmount != null) setAmount(flowAmount);
  }, [flowAmount]);

  const blocker =
    address == null
      ? 'Connect a wallet first.'
      : units == null || balance == null
        ? null
        : units > balance
          ? // A send that landed has spent the balance this amount was checked against.
            busy || flow.hasSucceeded
            ? null
            : limit == null
              ? `That is more than the ${shownBalance} ${tokenSymbol} you hold.`
              : limit.exceeded(`${shownBalance} ${tokenSymbol}`)
          : // A quote the vault refused to give is left to the send's own dry run to explain.
            quote.isError
            ? null
            : quote.quote == null
              ? 'Reading what this comes to from the vault.'
              : quote.quote === 0n
                ? quoteSpec.nothingRefusal
                : null;
  const steps = units == null || blocker != null ? [] : buildSteps(units);
  const needsApproval = steps[0]?.type === 'approve';
  const label = needsApproval ? `Approve and ${actionLabel.toLowerCase()}` : actionLabel;
  // Said before the wallet is asked: the approval is for exactly this amount, or an earlier one already covers it.
  const approvalNotice =
    approval == null || units == null || blocker != null
      ? null
      : needsApproval
        ? `Your wallet first approves exactly ${formatUnitsWithSymbol(units, approval.decimals, approval.symbol)} for this vault, then sends the ${actionLabel.toLowerCase()}.`
        : approval.allowance != null && approval.allowance > 0n
          ? `An earlier approval already lets this vault take ${
              approval.allowance >= UNLIMITED_ALLOWANCE
                ? `any amount of ${approval.symbol}`
                : formatUnitsWithSymbol(approval.allowance, approval.decimals, approval.symbol)
            }, so no new approval is needed.`
          : null;
  const { placeRefusal } = flow;
  const offersNetworkSwitch = network.isWrongNetwork && !busy && placeRefusal == null;
  const failure = flow.failure == null ? null : vaultFailureMessage(flow.failure);

  const forgetOutcome = () => {
    flow.dismissFailure();
    flow.clearSucceeded();
  };
  const run = async () => {
    if (steps.length === 0) return;
    // A failed flow restarts from the steps as they stand now: an approval that went through has left the list.
    await flow.start(steps, { amount });
  };

  return (
    <div className={s.panel} data-testid={testId}>
      <p className={s.formTitle}>{title}</p>
      <p className={s.small}>{explanation}</p>
      {modeSwitch?.(busy)}
      <div className={s.fieldHead}>
        <span>Amount in {tokenSymbol}</span>
        <span>
          {limit?.label ?? 'You hold'}{' '}
          <span className={s.mono} data-testid={`${testId}-balance`}>
            {shownBalance}
          </span>{' '}
          {tokenSymbol}
        </span>
      </div>
      <div className={s.inputRow} data-invalid={typed.problem != null}>
        <input
          inputMode="decimal"
          placeholder="0.00"
          autoComplete="off"
          value={amount}
          onChange={(event) => {
            forgetOutcome();
            setAmount(event.target.value);
          }}
          disabled={busy}
          aria-invalid={typed.problem != null}
          aria-label={`${title}: amount of ${tokenSymbol}`}
        />
        <button
          type="button"
          className={s.maxButton}
          disabled={busy || balance == null}
          onClick={() => {
            forgetOutcome();
            if (balance != null) setAmount(formatUnits(balance, tokenDecimals));
          }}
        >
          Max
        </button>
      </div>
      <AmountReading parsed={typed} />
      {againstHeld.note != null && typed.problem == null && !busy && !flow.hasSucceeded && (
        <p className={s.small} data-testid={`${testId}-held-note`}>
          {againstHeld.note}
        </p>
      )}
      {units != null && (
        <div data-testid={`${testId}-preview`}>
          <dl className={s.fees}>
            <div>
              <dt>
                {quoteSpec.label}
                {quote.isEstimate ? ', at today’s price' : ''}
              </dt>
              <dd>
                {quote.isError
                  ? 'The vault did not quote this'
                  : `${quote.isEstimate ? 'about ' : ''}${formatUnitsWithSymbol(
                      quote.quote,
                      quoteSpec.outputDecimals,
                      quoteSpec.outputSymbol
                    )}`}
              </dd>
            </div>
          </dl>
          {preview?.(units, quote.quote)}
        </div>
      )}
      {network.isWrongNetwork && placeRefusal == null && (
        <p className={s.small}>
          Your wallet is on another network. Switch it to {network.appChainName} to{' '}
          {actionLabel.toLowerCase()}.
        </p>
      )}
      {blocker != null && placeRefusal == null && (
        <p className={s.small} data-testid={`${testId}-blocker`}>
          {blocker}
        </p>
      )}
      {approvalNotice != null && placeRefusal == null && (
        <p className={s.small} data-testid={`${testId}-approval`}>
          {approvalNotice}
        </p>
      )}
      {busy && <p className={s.small}>Waiting for your wallet and the network.</p>}
      {failure != null && (
        <p className={s.smallCrit} data-testid={`${testId}-failure`}>
          {failure}
        </p>
      )}
      {placeRefusal != null ? (
        <PlaceRefusedButton refusal={placeRefusal} testId={`${testId}-submit`} />
      ) : (
        <button
          type="button"
          className={`btn btn-primary ${s.actionButton}`}
          onClick={offersNetworkSwitch ? network.switchToAppChain : run}
          disabled={
            offersNetworkSwitch
              ? network.isSwitching
              : busy || steps.length === 0 || !flow.isWalletReady
          }
          aria-label={busy ? `${actionLabel} pending` : undefined}
          data-testid={`${testId}-submit`}
        >
          {busy ? 'waiting…' : offersNetworkSwitch ? `Switch to ${network.appChainName}` : label}
        </button>
      )}
    </div>
  );
}

/** A button that sends one fixed action, a claim, locked while it is pending, its failure said under it. */
export function VaultClaimButton({
  testId,
  label,
  flowKey,
  steps,
}: {
  testId: string;
  label: string;
  flowKey: string | undefined;
  steps: VaultStep[];
}) {
  const network = useWalletNetwork();
  const flow = useVaultFlow({ flowKey, actionLabel: label });
  const busy = flow.isRunning;
  const offersNetworkSwitch = network.isWrongNetwork && !busy && flow.placeRefusal == null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <button
        type="button"
        className={`btn btn-secondary ${s.smallButton}`}
        onClick={
          offersNetworkSwitch ? network.switchToAppChain : () => void flow.start(steps, undefined)
        }
        disabled={offersNetworkSwitch ? network.isSwitching : busy || !flow.isWalletReady}
        aria-label={busy ? `${label} pending` : undefined}
        data-testid={testId}
      >
        {busy ? 'waiting…' : offersNetworkSwitch ? `Switch to ${network.appChainName}` : label}
      </button>
      {flow.failure != null && (
        <p className={s.smallCrit} data-testid={`${testId}-failure`}>
          {vaultFailureMessage(flow.failure)}
        </p>
      )}
    </div>
  );
}
