import { useCallback, useEffect, useState } from 'react';

import InfoTip from '@/design/InfoTip';
import PlaceRefusedButton from '@/design/PlaceRefusedButton';
import { type Address, formatUnits, parseUnits } from 'viem';
import { useAccount, usePublicClient } from 'wagmi';

import { chain } from '@/constants/chain';
import type { VaultEntry } from '@/constants/vaults';

import { type UsdPrimeFeeQuote, useUsdPrimeFeeQuote } from '@/hooks/Vaults/useUsdPrimeFeeQuote';
import type { UsdPrimeOutlookRead } from '@/hooks/Vaults/useUsdPrimeOutlook';
import { useVaultFlow } from '@/hooks/Vaults/useVaultFlow';
import type { VaultSnapshot } from '@/hooks/Vaults/useVaults';
import { useWalletNetwork } from '@/hooks/Vaults/useWalletNetwork';

import {
  amountAgainstHeld,
  describeWait,
  formatChainMoment,
  formatExactUnitsWithSymbol,
  formatHeldAmount,
  formatUnitsWithSymbol,
  formatWadPercent,
  parseAmountInput,
} from '@/lib/vaults/amounts';
import {
  mayHaveBeenSent,
  type VaultStep,
  type VaultStepContext,
  vaultFailureMessage,
} from '@/lib/vaults/steps';
import { vaultFlowKey } from '@/lib/vaults/transactionFlows';
import {
  defaultMaxFee,
  OPEN_STATUSES,
  type UsdPrimeCash,
  type UsdPrimeRequest,
  type UsdPrimeState,
  usdPrimeStatusWords,
} from '@/lib/vaults/usdPrime';
import {
  usdPrimeApprovalStep,
  usdPrimeCancelStep,
  usdPrimeClaimAssetsStep,
  usdPrimeClaimRefundStep,
  usdPrimeClaimReturnedStep,
  usdPrimeClaimSharesStep,
  usdPrimeRequestDepositStep,
  usdPrimeRequestRedeemStep,
  usdPrimeRequeueStep,
} from '@/lib/vaults/usdPrimeSteps';
import { usdPrimeWithdrawal } from '@/lib/vaults/withdrawalSteps';

import AmountReading from './AmountReading';
import Figure from './Figure';
import LineWithTip from './LineWithTip';
import Section from './Section';
import ShareValueMoves from './ShareValueMoves';
import TokenName from './TokenName';
import UsdPrimeInvestments from './UsdPrimeInvestments';
import WithdrawalSteps from './WithdrawalSteps';
import { describeScheduledChanges } from './usdPrimeChangeWords';
import type { LossWarning } from './usdPrimeWarningWords';
import s from './vaults.module.css';

/*
 * The USD Prime Vault's actions on its page, ported from v2-interface's `pages/Vaults/UsdPrimeVaultActions.tsx` with
 * the same rules and test ids, drawn in the DiversiFi app design, with this app's own words on the request forms. Every deposit and withdrawal is a request the
 * operator settles later at that moment's price, each with a maximum fee: if the fees due when it is processed are
 * higher, the request is handed back. A whitelisted wallet requests at the vault itself; every other wallet at
 * a screening contract, which DiversiFi checks first and which charges a flat screening fee even when it turns a
 * request down or the vault later hands it back. Claims always happen at the vault.
 *
 * Plain version: you ask to put money in or take it out, DiversiFi processes the asks in order, and you then collect
 * what you are owed here. Each ask says the most you are willing to pay in fees, and is given back if fees went
 * higher, less the checking fee if it had already passed its check.
 */

/** One-press action (claim, cancel, requeue), with its own failure line. Its flow is kept under `flowKey`
 *  (`transactionFlows.ts`), so it stays locked while its transaction is on the way, even after leaving the page. */
function VaultActionButton({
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

type RouteNoticeProps = {
  state: UsdPrimeState;
  assetSymbol: string;
  assetDecimals: number;
  shareSymbol: string;
  shareDecimals: number;
};

/** The route a screened request takes, and what it costs; nothing for a whitelisted wallet. */
function RouteNotice({
  state,
  assetSymbol,
  assetDecimals,
  shareSymbol,
  shareDecimals,
}: RouteNoticeProps) {
  const wallet = state.wallet;
  // A whitelisted wallet's requests go straight into the vault's queue, with nothing to explain.
  if (wallet?.isWhitelisted) return null;
  // Until a wallet is connected and read, its route is not known, so the notice names the wallets it is about
  // (docs/decisions/2026-12-29-usd-prime-details-say-how-requests-are-handled-before-a-wallet-connects.md).
  const checkedWallet =
    wallet == null ? 'a wallet that is not on its approved list' : 'this wallet';
  return (
    <p className={s.noteFg} data-testid="usd-prime-route" data-route="screened">
      DiversiFi checks every request from {checkedWallet} before it enters the vault’s queue. Each
      checked deposit costs a screening fee of{' '}
      {formatUnitsWithSymbol(state.depositScreeningFee, assetDecimals, assetSymbol)} and each
      checked withdrawal{' '}
      {formatUnitsWithSymbol(state.withdrawalScreeningFee, assetDecimals, assetSymbol)}, taken even
      if the request is turned down. Checked deposits start at{' '}
      {formatUnitsWithSymbol(
        state.minimumDeposit + state.depositScreeningFee,
        assetDecimals,
        assetSymbol,
        'up'
      )}{' '}
      and checked withdrawals at{' '}
      {formatUnitsWithSymbol(
        state.minimumRedeemShares + state.withdrawalScreeningFeeShares,
        shareDecimals,
        shareSymbol,
        'up'
      )}
      , the vault’s minimums plus the screening fee. You can cancel a request until it has been
      checked.
    </p>
  );
}

const SHARE_LOGO = '/brand/usd-prime-share.svg';

/** Said beside the screening fee while no wallet is connected, when the visitor's own route is not known. */
const APPROVED_LIST_PAYS_NO_SCREENING_FEE =
  'Wallets on DiversiFi’s approved list pay no screening fee.';

/** Why nothing can be requested right now, whatever the amount, or null. */
const requestRefusal = (state: UsdPrimeState, direction: 'deposit' | 'withdrawal') => {
  const wallet = state.wallet;
  if (wallet == null) return null;
  if (wallet.isFrozen) {
    return 'This wallet is frozen at this vault, so it can’t make requests until DiversiFi unfreezes it.';
  }
  if (!wallet.isWhitelisted && !state.screenersVerified) {
    return 'This vault’s screening contracts did not check out on chain, so the app will not send a request through them.';
  }
  if (direction === 'deposit' && !state.depositsOpen) {
    return 'Deposits are switched off at this vault right now. Requests already made stay in the queue.';
  }
  return null;
};

/**
 * One request form: an amount, then on one line beneath it the minimum and the fee it is expected to pay at today's
 * settings, and below that what it is expected to receive (shares for a deposit, the asset for a withdrawal). The most
 * the wallet accepts in fees is set automatically to twice the expected fee and sits, with a Modify button, in the
 * expected fee's info pop-up. The form carries no explanatory sentences: they sit behind its info icons.
 *
 * With the vault's lens, the withdrawal form also says what is available now (`UsdPrimeCash`). A request that would
 * put more in the vault's queue than that is paid whole and in order, so it waits until the vault has the cash for all
 * of it; the form then offers to split it into two requests, the first sized to today's cash, beside requesting it
 * whole.
 */
function UsdPrimeRequestForm({
  entry,
  vault,
  state,
  context,
  direction,
}: {
  entry: VaultEntry;
  vault: VaultSnapshot;
  state: UsdPrimeState;
  context: VaultStepContext | null;
  direction: 'deposit' | 'withdrawal';
}) {
  const wallet = state.wallet;
  // A wallet not connected yet may not be on the approved list, so the form counts what a checked request costs, the
  // higher figures: connecting a wallet can lower what a visitor read here, never raise it
  // (docs/decisions/2026-12-26-usd-prime-forms-count-the-screening-fee-before-a-wallet-connects.md).
  const screened = !wallet?.isWhitelisted;
  const isDeposit = direction === 'deposit';
  // The withdrawal form counts in shares and never names the share token's code.
  const tokenSymbol = isDeposit ? vault.assetSymbol : 'shares';
  const tokenLogo = isDeposit ? '/currencies/usdc.png' : SHARE_LOGO;
  const tokenDecimals = isDeposit ? vault.assetDecimals : vault.shareDecimals;
  const balance = isDeposit ? vault.wallet?.assetBalance : vault.wallet?.shares;
  const testId = isDeposit ? 'usd-prime-deposit' : 'usd-prime-withdrawal';
  const actionLabel = isDeposit ? 'Request deposit' : 'Request withdrawal';
  // The smallest request the contracts accept: the vault's minimum, plus the screening fee (in shares, rounded up, for
  // a withdrawal) when the request goes through screening first.
  const minimum = isDeposit
    ? state.minimumDeposit + (screened ? state.depositScreeningFee : 0n)
    : state.minimumRedeemShares + (screened ? state.withdrawalScreeningFeeShares : 0n);
  // Rounded up, so the amount shown is never under the real minimum.
  const shownMinimum = formatUnitsWithSymbol(minimum, tokenDecimals, tokenSymbol, 'up');
  const minimumReason = screened
    ? `the vault’s minimum of ${
        isDeposit
          ? formatUnitsWithSymbol(state.minimumDeposit, tokenDecimals, tokenSymbol)
          : formatUnitsWithSymbol(state.minimumRedeemShares, tokenDecimals, tokenSymbol)
      } plus the screening fee${isDeposit ? '' : ' in shares'}`
    : 'the vault’s minimum';

  const [amount, setAmount] = useState('');
  // What Max picked, or the part of a split that was not sent, to the last unit, sent as it was picked while the field
  // shows it rounded to two decimals, so a balance read again later changes neither the quote nor the request.
  const [exactUnits, setExactUnits] = useState<bigint>();
  const [maxFeeText, setMaxFeeText] = useState('');
  const [maxFeeEdited, setMaxFeeEdited] = useState(false);
  const [maxFeeOpen, setMaxFeeOpen] = useState(false);
  const { address } = useAccount();
  // The wallet the amount belongs to: the one it was typed or picked with, or the first to connect after it was typed
  // with none.
  const [amountOwner, setAmountOwner] = useState(address);
  const isTypedWithNoWallet = amountOwner == null && amount !== '';
  const network = useWalletNetwork();

  // Its refusals are worded for one token ("USDC has 6 decimal places"), which "shares" cannot stand in for.
  const typed = parseAmountInput(amount, tokenDecimals, isDeposit ? tokenSymbol : undefined);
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
  const picked = exactUnits ?? parsed;
  // Nothing to quote or send until the amount is above zero, whether typed or picked by Max on an empty balance.
  const units = picked != null && picked > 0n ? picked : undefined;
  const feeQuote = useUsdPrimeFeeQuote(entry, state, direction, units, screened);
  const expected = feeQuote.quote?.total;
  // The quote for the amount in the field now, or null while there is none to show.
  const quote = units != null ? (feeQuote.quote ?? null) : null;

  // Until the wallet edits it, the maximum fee follows today's expected fee.
  const suggestedMaxFee =
    expected == null ? undefined : defaultMaxFee(expected, vault.assetDecimals);
  useEffect(() => {
    if (!maxFeeEdited) {
      setMaxFeeText(
        suggestedMaxFee == null ? '' : formatUnits(suggestedMaxFee, vault.assetDecimals)
      );
    }
  }, [maxFeeEdited, suggestedMaxFee, vault.assetDecimals]);
  const typedMaxFee = parseAmountInput(maxFeeText, vault.assetDecimals, vault.assetSymbol);
  let maxFee: bigint | undefined;
  try {
    maxFee =
      typedMaxFee.amount === '' ? undefined : parseUnits(typedMaxFee.amount, vault.assetDecimals);
  } catch {
    maxFee = undefined;
  }

  const clear = useCallback(() => {
    setAmount('');
    setExactUnits(undefined);
    setMaxFeeEdited(false);
    setMaxFeeOpen(false);
  }, []);
  // Kept outside the form (`transactionFlows.ts`), so leaving the page and coming back keeps a send locked, a split's
  // pressed button as it was, and a failure's outcome on the form.
  const flow = useVaultFlow<RequestFlowInputs>({
    flowKey: vaultFlowKey(entry.address, `usd-prime-${direction}`, address),
    actionLabel,
    onSucceeded: clear,
    // It is newer than any send that the wallet which connects had finished by then.
    forgetsFinished: isTypedWithNoWallet,
  });
  const busy = flow.isRunning;
  // Another wallet than the amount's starts empty, since the amount was weighed against a balance that is not its own.
  // Done before the stored send is taken in below, so a send of the wallet that connects still takes the field.
  if (address != null && address !== amountOwner && (busy || !isTypedWithNoWallet)) {
    setAmountOwner(address);
    if (amountOwner != null) {
      clear();
      flow.clearSucceeded();
    }
  }
  // An amount typed with no wallet gets its owner only here, after the wallet's finished send was left out of a whole
  // render and forgotten: with an owner sooner, that send would take the field.
  useEffect(() => {
    if (address != null) setAmountOwner((owner) => owner ?? address);
  }, [address]);
  // The split being sent, kept with the flow while it runs: the reads that refresh after its first request change what
  // would be offered now, and the pressed button must stay as it was.
  const sendingSplit = busy ? flow.inputs?.split : undefined;
  const splitFailure = splitFailureOf(flow.inputs, flow.failure, flow.failedStep);
  // A form mounted while its send runs, or after it failed, shows what the send was for; after a failure the field
  // holds only what can still be sent without sending anything twice (`fieldAfter`). Taken in while rendering, not in
  // an effect, so the render that first sees a send end already holds its outcome: one that still held the amount
  // just sent would offer it again, its buttons unlocked.
  const [fieldFlow, setFieldFlow] = useState<{ inputs?: RequestFlowInputs; failure?: unknown }>({});
  if (flow.inputs !== fieldFlow.inputs || flow.failure !== fieldFlow.failure) {
    setFieldFlow({ inputs: flow.inputs, failure: flow.failure });
    const field =
      flow.inputs == null ? undefined : fieldAfter(flow.inputs, flow.failure, flow.failedStep);
    if (flow.inputs != null && field == null) clear();
    if (field != null) {
      setExactUnits(field.exactUnits);
      setAmount(
        field.exactUnits == null
          ? field.amount
          : formatHeldAmount(field.exactUnits, tokenDecimals).replace(/,/g, '')
      );
      if (field.editedMaxFee != null) {
        setMaxFeeEdited(true);
        setMaxFeeText(field.editedMaxFee);
      }
    }
  }

  const shownBalance = balance == null ? '-' : formatHeldAmount(balance, tokenDecimals);
  const fixedRefusal = requestRefusal(state, direction);
  const blocker =
    address == null
      ? 'Connect a wallet first.'
      : wallet == null
        ? 'Reading this wallet’s balance.'
        : fixedRefusal != null
          ? fixedRefusal
          : units == null
            ? null
            : balance != null && units > balance && !busy && !flow.hasSucceeded
              ? `That is more than the ${shownBalance} ${tokenSymbol} you hold.`
              : units < minimum
                ? `${isDeposit ? 'Deposits' : 'Withdrawals'} start at ${shownMinimum}, ${minimumReason}.`
                : feeQuote.isError
                  ? 'The vault did not quote the fees for this amount.'
                  : feeQuote.quote == null
                    ? 'Reading the fees for this amount from the vault.'
                    : !feeQuote.quote.worthMoreThanFees
                      ? 'This request is worth no more than its fees, so enter a larger amount.'
                      : maxFee == null
                        ? 'Enter a max fee.'
                        : maxFee < feeQuote.quote.total
                          ? 'Your max fee is below today’s expected fee.'
                          : null;

  const target: Address = screened
    ? isDeposit
      ? state.depositScreener
      : state.withdrawalScreener
    : entry.address;
  const currentAllowance = isDeposit
    ? screened
      ? wallet?.assetAllowanceToDepositScreener
      : wallet?.assetAllowanceToVault
    : screened
      ? wallet?.shareAllowanceToWithdrawalScreener
      : undefined;
  // A whitelisted withdrawal is requested by the owner itself, so it needs no approval.
  const needsApproval =
    units != null &&
    currentAllowance != null &&
    (isDeposit || screened) &&
    currentAllowance < units;
  // One exact approval of the whole amount, whether it is then requested whole or split.
  const approvalSteps: VaultStep[] =
    context == null || units == null || !needsApproval
      ? []
      : [
          usdPrimeApprovalStep(
            context,
            isDeposit ? vault.asset : entry.address,
            target,
            units,
            isDeposit ? vault.assetSymbol : vault.symbol,
            isDeposit ? undefined : 'your share approval'
          ),
        ];
  const steps: VaultStep[] =
    context == null || units == null || maxFee == null || blocker != null
      ? []
      : [
          ...approvalSteps,
          isDeposit
            ? usdPrimeRequestDepositStep(context, target, screened, units, maxFee)
            : usdPrimeRequestRedeemStep(context, target, screened, units, maxFee),
        ];
  const cash = isDeposit ? undefined : state.cash;
  const isOverAvailable =
    cash != null && units != null && queuedSharesOf(units, state, screened) > cash.availableShares;
  const splitParts = isOverAvailable ? splitWithdrawal(units, minimum, state, screened) : undefined;
  const firstQuote = useUsdPrimeFeeQuote(entry, state, direction, splitParts?.first, screened);
  const secondQuote = useUsdPrimeFeeQuote(entry, state, direction, splitParts?.second, screened);
  // Each part carries its own max fee: the one the wallet typed, or twice that part's own expected fee.
  const partMaxFee = (partQuote: UsdPrimeFeeQuote | undefined) =>
    partQuote == null
      ? undefined
      : maxFeeEdited
        ? maxFee
        : defaultMaxFee(partQuote.total, vault.assetDecimals);
  const { placeRefusal } = flow;
  const offeredSplit = ((): WithdrawalSplit | undefined => {
    if (splitParts == null || blocker != null || placeRefusal != null) return undefined;
    const first = firstQuote.quote;
    const second = secondQuote.quote;
    const firstMaxFee = partMaxFee(first);
    const secondMaxFee = partMaxFee(second);
    if (first == null || second == null || firstMaxFee == null || secondMaxFee == null) {
      return undefined;
    }
    // Each part must pass the same fee rule a request of its size meets, and keep its fees under its max fee.
    const partHolds = (quote: UsdPrimeFeeQuote, partMax: bigint) =>
      quote.worthMoreThanFees && partMax >= quote.total;
    if (!partHolds(first, firstMaxFee) || !partHolds(second, secondMaxFee)) return undefined;
    return {
      ...splitParts,
      firstFee: first.total,
      secondFee: second.total,
      firstMaxFee,
      secondMaxFee,
      firstReceived: first.expectedReceived,
      secondReceived: second.expectedReceived,
    };
  })();
  const shownSplit = busy ? sendingSplit : offeredSplit;
  const splitSteps: VaultStep[] =
    context == null || offeredSplit == null || steps.length === 0
      ? []
      : [
          ...approvalSteps,
          usdPrimeRequestRedeemStep(
            context,
            target,
            screened,
            offeredSplit.first,
            offeredSplit.firstMaxFee
          ),
          usdPrimeRequestRedeemStep(
            context,
            target,
            screened,
            offeredSplit.second,
            offeredSplit.secondMaxFee
          ),
        ];
  const label =
    shownSplit != null
      ? 'Request it whole'
      : needsApproval
        ? `Approve and ${actionLabel.toLowerCase()}`
        : actionLabel;
  const offersNetworkSwitch = network.isWrongNetwork && !busy && placeRefusal == null;
  const failure = flow.failure == null ? null : vaultFailureMessage(flow.failure);
  const inAsset = (value: bigint | undefined) =>
    formatUnitsWithSymbol(value, vault.assetDecimals, vault.assetSymbol);
  // Max fees are limits the wallet agrees to, shown to their last unit.
  const capInAsset = (value: bigint | undefined) =>
    formatExactUnitsWithSymbol(value, vault.assetDecimals, vault.assetSymbol);

  const inputsWith = (split: WithdrawalSplit | undefined): RequestFlowInputs => ({
    amount,
    exactUnits,
    editedMaxFee: maxFeeEdited ? maxFeeText : undefined,
    split,
  });
  const run = async () => {
    if (steps.length === 0) return;
    await flow.start(steps, inputsWith(undefined));
  };
  const runSplit = async () => {
    if (splitSteps.length === 0 || offeredSplit == null) return;
    await flow.start(splitSteps, inputsWith(offeredSplit));
  };

  return (
    <div className={s.panel} data-testid={testId}>
      <div className={s.formTitleRow}>
        <p className={s.formTitle}>{actionLabel}</p>
        <InfoTip
          label={isDeposit ? 'How a deposit request works' : 'How a withdrawal request works'}
          testId={`${testId}-info`}
        >
          <span>
            {isDeposit
              ? `DiversiFi settles deposits in order, at the share price of that moment, and you then claim your shares here.`
              : `DiversiFi settles withdrawals in order, at the share price of that moment, so your shares keep sharing gains and losses until then. You then claim the ${vault.assetSymbol} here.`}
            {entry.estimatedReadySeconds != null &&
              ` We estimate a request is ready to claim ${describeWait(entry.estimatedReadySeconds)} after it is made; that is our estimate, not a promise.`}
          </span>
          <span>
            The minimum is {shownMinimum}: {minimumReason}.
            {screened &&
              ' A request that would be under the vault’s minimum after the screening fee is handed back whole when it is checked.'}
            {wallet == null && ` ${APPROVED_LIST_PAYS_NO_SCREENING_FEE}`}
          </span>
        </InfoTip>
      </div>
      <div className={s.fieldHead}>
        <span>
          Amount in <TokenName logo={tokenLogo}>{tokenSymbol}</TokenName>
        </span>
        <span>
          You hold{' '}
          <span className={s.mono} data-testid={`${testId}-balance`}>
            {shownBalance}
          </span>{' '}
          <TokenName logo={tokenLogo}>{tokenSymbol}</TokenName>
        </span>
      </div>
      <div className={s.inputRow} data-invalid={typed.problem != null}>
        <input
          inputMode="decimal"
          placeholder="0.00"
          autoComplete="off"
          value={amount}
          onChange={(event) => {
            flow.dismissFailure();
            flow.clearSucceeded();
            setExactUnits(undefined);
            setAmount(event.target.value);
            setAmountOwner(address);
          }}
          disabled={busy}
          aria-invalid={typed.problem != null}
          aria-label={`${actionLabel}: amount of ${tokenSymbol}`}
          data-testid={`${testId}-amount`}
        />
        <button
          type="button"
          className={s.maxButton}
          disabled={busy || balance == null}
          onClick={() => {
            flow.dismissFailure();
            flow.clearSucceeded();
            if (balance == null) return;
            setExactUnits(balance);
            setAmount(formatHeldAmount(balance, tokenDecimals).replace(/,/g, ''));
          }}
        >
          Max
        </button>
      </div>
      <AmountReading parsed={typed} />
      {againstHeld.note != null && exactUnits == null && (
        <p className={s.small} data-testid={`${testId}-held-note`}>
          {againstHeld.note}
        </p>
      )}
      <div className={s.formLine}>
        <span data-testid={`${testId}-minimum`}>
          Minimum {formatUnitsWithSymbol(minimum, tokenDecimals, undefined, 'up')}{' '}
          <TokenName logo={tokenLogo}>{tokenSymbol}</TokenName>
        </span>
        <span className={s.formLineFigure}>
          Expected fee
          <InfoTip
            label="About the expected fee and your max fee"
            testId={`${testId}-fee-info`}
            interactive
          >
            <span>
              Fees can rise before your request is settled, so the fee at settlement may be higher.{' '}
              {wallet?.isWhitelisted
                ? 'If it is above your max fee, your whole request is handed back to you, untouched.'
                : `If it is above your max fee, your request is handed back to you, less ${wallet == null ? 'any' : 'the'} screening fee.`}
            </span>
            {screened && quote != null && (
              <span>
                Includes a {inAsset(quote.screeningFee)} screening fee, kept even if the request is
                turned down.
                {wallet == null && ` ${APPROVED_LIST_PAYS_NO_SCREENING_FEE}`}
              </span>
            )}
            {shownSplit != null && (
              <span data-testid={`${testId}-split-fees`}>
                Split: the two requests are expected to pay{' '}
                {inAsset(shownSplit.firstFee + shownSplit.secondFee)} in fees, and each keeps its
                own max fee, {capInAsset(shownSplit.firstMaxFee)} and{' '}
                {capInAsset(shownSplit.secondMaxFee)}, so at most{' '}
                {capInAsset(shownSplit.firstMaxFee + shownSplit.secondMaxFee)} in all.
              </span>
            )}
            <span className={s.tipMaxFee}>
              <span>Max fee</span>
              {maxFeeOpen ? (
                <span
                  className={`${s.inputRow} ${s.feeInput}`}
                  data-invalid={typedMaxFee.problem != null}
                >
                  <input
                    inputMode="decimal"
                    autoComplete="off"
                    value={maxFeeText}
                    onChange={(event) => {
                      flow.dismissFailure();
                      setMaxFeeEdited(true);
                      setMaxFeeText(event.target.value);
                    }}
                    disabled={busy}
                    aria-invalid={typedMaxFee.problem != null}
                    aria-label={`${actionLabel}: max fee in ${vault.assetSymbol}`}
                    data-testid={`${testId}-max-fee`}
                  />
                  <span className={s.feeInputUnit}>{vault.assetSymbol}</span>
                </span>
              ) : (
                <>
                  <span className={s.mono} data-testid={`${testId}-max-fee-value`}>
                    {capInAsset(maxFee)}
                  </span>
                  <button
                    type="button"
                    className={s.textButton}
                    onClick={() => setMaxFeeOpen(true)}
                    disabled={busy}
                    aria-label={`${actionLabel}: modify the max fee`}
                    data-testid={`${testId}-max-fee-modify`}
                  >
                    Modify
                  </button>
                </>
              )}
            </span>
            {maxFeeOpen && <AmountReading parsed={typedMaxFee} />}
          </InfoTip>
          <span className={s.mono} data-testid={`${testId}-expected-fee`}>
            {quote == null ? '-' : inAsset(quote.total)}
          </span>
        </span>
      </div>
      <div className={s.formLine}>
        <span>
          {isDeposit ? 'Expected shares received' : `Expected ${vault.assetSymbol} received`}
        </span>
        <span className={s.mono} data-testid={`${testId}-expected-received`}>
          {quote == null ? (
            '-'
          ) : isDeposit ? (
            <>
              {formatUnitsWithSymbol(quote.expectedReceived, vault.shareDecimals, undefined)}{' '}
              <TokenName logo={SHARE_LOGO}>shares</TokenName>
            </>
          ) : (
            inAsset(quote.expectedReceived)
          )}
        </span>
      </div>
      {cash !== undefined && (
        <AvailableNow
          cash={cash}
          state={state}
          screened={screened}
          vault={vault}
          isOver={isOverAvailable}
        />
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
      {isOverAvailable && blocker == null && placeRefusal == null && (
        <p className={s.small} data-testid={`${testId}-over-available`}>
          {cash?.isFloor
            ? 'May be more than is available now. Whole, it would then wait until the vault has the cash.'
            : 'More than is available now. Whole, it waits until the vault has the cash.'}
        </p>
      )}
      {needsApproval && blocker == null && units != null && placeRefusal == null && (
        <p className={s.small} data-testid={`${testId}-approval`}>
          Your wallet first approves exactly{' '}
          {formatUnitsWithSymbol(units, tokenDecimals, tokenSymbol)} for{' '}
          {screened ? 'the screening contract' : 'this vault'}, then sends the request
          {shownSplit != null ? ', or both requests of the split' : ''}.
        </p>
      )}
      {busy && <p className={s.small}>Waiting for your wallet and the network.</p>}
      {splitFailure != null && splitOutcome(splitFailure) != null && (
        <p className={s.small} data-testid={`${testId}-split-outcome`}>
          {splitOutcome(splitFailure)}
        </p>
      )}
      {failure != null && (
        <p className={s.smallCrit} data-testid={`${testId}-failure`}>
          {splitFailure == null
            ? failure
            : `${splitFailure.part === 'first' ? 'First' : 'Second'} request: ${failure}`}
        </p>
      )}
      {shownSplit != null && (
        <button
          type="button"
          className={`btn btn-primary ${s.actionButton}`}
          onClick={offersNetworkSwitch ? network.switchToAppChain : runSplit}
          disabled={
            offersNetworkSwitch
              ? network.isSwitching
              : busy || splitSteps.length === 0 || !flow.isWalletReady
          }
          aria-label={busy && sendingSplit != null ? 'Split pending' : undefined}
          data-testid={`${testId}-split`}
        >
          {busy && sendingSplit != null
            ? 'waiting…'
            : offersNetworkSwitch
              ? `Switch to ${network.appChainName}`
              : `Split: ${wholeUnits(shownSplit.firstReceived, vault.assetDecimals)} now, ${wholeUnits(shownSplit.secondReceived, vault.assetDecimals)} later`}
        </button>
      )}
      {placeRefusal != null && (
        <PlaceRefusedButton refusal={placeRefusal} testId={`${testId}-submit`} />
      )}
      {placeRefusal == null && !(shownSplit != null && offersNetworkSwitch) && (
        <button
          type="button"
          className={`btn ${shownSplit != null ? 'btn-secondary' : 'btn-primary'} ${s.actionButton}`}
          onClick={offersNetworkSwitch ? network.switchToAppChain : run}
          disabled={
            offersNetworkSwitch
              ? network.isSwitching
              : busy || steps.length === 0 || !flow.isWalletReady
          }
          aria-label={busy && sendingSplit == null ? `${actionLabel} pending` : undefined}
          data-testid={`${testId}-submit`}
        >
          {busy && sendingSplit == null
            ? 'waiting…'
            : offersNetworkSwitch
              ? `Switch to ${network.appChainName}`
              : label}
        </button>
      )}
    </div>
  );
}

/** A withdrawal split in two: the first part sized to today's cash, the second the rest, with each part's expected fee,
 *  its own max fee and what each is expected to pay out. */
type WithdrawalSplit = {
  first: bigint;
  second: bigint;
  firstFee: bigint;
  secondFee: bigint;
  firstMaxFee: bigint;
  secondMaxFee: bigint;
  firstReceived: bigint;
  secondReceived: bigint;
};

/** What the request form held when its send started, kept with its flow so a form mounted later can show it. */
type RequestFlowInputs = {
  amount: string;
  exactUnits: bigint | undefined;
  /** The max fee as typed, when the wallet modified it. */
  editedMaxFee: string | undefined;
  /** The split, when the press was the split's. */
  split: WithdrawalSplit | undefined;
};

type FailedStep = { index: number; of: number };

/** Which request of a split failed, and whether it may have been sent all the same (`mayHaveBeenSent`). */
type SplitFailure = { part: 'first' | 'second'; mayHaveBeenSent: boolean };

/** The split request that failed, or undefined when no split failed at one of its two requests: a failed approval
 *  before them sent nothing. */
const splitFailureOf = (
  inputs: RequestFlowInputs | undefined,
  failure: unknown,
  failedStep: FailedStep | undefined
): SplitFailure | undefined => {
  if (inputs?.split == null || failure == null || failedStep == null) return undefined;
  // The two requests are the last two steps.
  const firstStep = failedStep.of - 2;
  if (failedStep.index < firstStep) return undefined;
  return {
    part: failedStep.index === firstStep ? 'first' : 'second',
    mayHaveBeenSent: mayHaveBeenSent(failure),
  };
};

/**
 * What the field holds for a flow that runs or failed: what it was sent for, except that a request that may have been
 * sent leaves it empty (undefined), so the same press cannot send it twice, and a split whose first request was sent
 * and whose second surely was not holds exactly the second's shares, so the rest can still be requested.
 */
const fieldAfter = (
  inputs: RequestFlowInputs,
  failure: unknown,
  failedStep: FailedStep | undefined
): Omit<RequestFlowInputs, 'split'> | undefined => {
  if (failure == null || failedStep == null) return inputs;
  const split = splitFailureOf(inputs, failure, failedStep);
  if (split != null) {
    if (split.mayHaveBeenSent) return undefined;
    return split.part === 'second' ? { ...inputs, exactUnits: inputs.split?.second } : inputs;
  }
  // A whole request is its last step; a failed approval before it sent no request.
  return failedStep.index === failedStep.of - 1 && mayHaveBeenSent(failure) ? undefined : inputs;
};

/** What a split that failed part way left behind, beside the failure itself; null when nothing was sent. */
const splitOutcome = ({ part, mayHaveBeenSent: unknown }: SplitFailure) => {
  if (part === 'second') {
    return unknown
      ? 'The first request was sent. Check your requests before you send the rest.'
      : 'The first request was sent. The second was not, so its shares are back in the field.';
  }
  return unknown ? 'The second request was not sent.' : null;
};

/** The shares a withdrawal of `units` puts in the vault's queue: all of them, or for a screened one those left after the
 *  screening fee in shares, which screening takes first. */
const queuedSharesOf = (units: bigint, state: UsdPrimeState, screened: boolean) => {
  const feeShares = screened ? state.withdrawalScreeningFeeShares : 0n;
  return units > feeShares ? units - feeShares : 0n;
};

/**
 * How a withdrawal of `units` splits: a first part as large as today's cash allows (`UsdPrimeCash.splitFirstShares`,
 * plus the screening fee in shares, which screening takes before the queue), but leaving the second at least the
 * form's `minimum`; undefined when the first would be under the minimum, as when nothing is available.
 */
const splitWithdrawal = (
  units: bigint | undefined,
  minimum: bigint,
  state: UsdPrimeState,
  screened: boolean
) => {
  const cash = state.cash;
  if (cash == null || units == null || units < minimum * 2n) return undefined;
  const feeShares = screened ? state.withdrawalScreeningFeeShares : 0n;
  const largestFirst = cash.splitFirstShares + feeShares;
  const first = largestFirst < units - minimum ? largestFirst : units - minimum;
  if (first < minimum) return undefined;
  return { first, second: units - first };
};

/** An amount of the asset in whole units, rounded down, as the split button names its parts: "50,302". */
const wholeUnits = (units: bigint, decimals: number) =>
  formatUnitsWithSymbol(units, decimals, undefined, 'down', 0);

/**
 * The withdrawal form's Available now line (`UsdPrimeCash.availableNow`), amber when the request is larger. It reads
 * "At least" while the figure is only a floor (`UsdPrimeCash.isFloor`), and a dash while the lens did not answer.
 */
function AvailableNow({
  cash,
  state,
  screened,
  vault,
  isOver,
}: {
  cash: UsdPrimeCash | null;
  state: UsdPrimeState;
  screened: boolean;
  vault: VaultSnapshot;
  isOver: boolean;
}) {
  const isFloor = cash?.isFloor ?? false;
  return (
    <div className={s.formLine}>
      <span className={s.formLineFigure}>
        Available now
        <InfoTip label="About what is available now" testId="usd-prime-withdrawal-available-info">
          <span>
            What the vault could pay out today: its cash and what Aave can hand back now, less the
            withdrawals already waiting ahead of a new request
            {screened ? ', those waiting to be checked included' : ''}.
          </span>
          <span>
            It is today’s figure, not a promise: repaid loans, settled deposits and other
            withdrawals change it before your request is settled.
          </span>
          <span>
            {isFloor
              ? 'Withdrawals are paid whole and in order. This figure may be low, so a larger request may still be paid; if not, it waits until the vault has the cash for all of it.'
              : 'Withdrawals are paid whole and in order, so a larger request waits until the vault has the cash for all of it.'}{' '}
            A split’s first part stays a little under this figure, as the share price rises until
            settlement, and each part pays its own fees.
          </span>
          {cash != null && !cash.venueCashKnown && !state.venueUnreadable && (
            <span>Aave’s cash could not be read, so this leaves it out.</span>
          )}
          {cash != null && cash.screeningQueueShares > 0n && (
            <span>
              Withdrawals waiting to be checked count whole, their screening fees too, so this may
              be a little low.
            </span>
          )}
          {state.venueUnreadable && (
            <span>The vault can’t read its Aave balance, so it pays out nothing until it can.</span>
          )}
        </InfoTip>
      </span>
      <span
        className={`${s.mono} ${isOver ? s.overAvailable : ''}`}
        data-testid="usd-prime-withdrawal-available"
        data-over={isOver}
      >
        {cash == null
          ? '-'
          : `${isFloor ? 'At least ' : ''}${formatUnitsWithSymbol(cash.availableNow, vault.assetDecimals, vault.assetSymbol)}`}
      </span>
    </div>
  );
}

const elapsed = (seconds: bigint) => {
  const sizes: [number, string][] = [
    [86_400, 'day'],
    [3_600, 'hour'],
    [60, 'minute'],
  ];
  const total = Number(seconds);
  for (const [size, name] of sizes) {
    if (total >= size) {
      const count = Math.floor(total / size);
      return `${count} ${name}${count === 1 ? '' : 's'}`;
    }
  }
  return 'under a minute';
};

/** Whether a request's row offers Cancel now, which the withdrawal guide follows too: never while its wallet is frozen. */
const showsCancel = (request: UsdPrimeRequest, walletFrozen: boolean) =>
  request.canCancel && !walletFrozen;

/** A request's identity on the page: where it waits, which way it goes and its id there. The vault numbers deposit and
 *  withdrawal requests apart, so an id alone can name two of a wallet's requests. */
const requestKey = (request: UsdPrimeRequest) =>
  `${request.place}-${request.direction}-${request.id.toString()}`;

/** The flow key of a request row's one-press action: one per request (`requestKey`). */
const requestFlowKey = (
  context: VaultStepContext,
  action: 'cancel' | 'requeue',
  request: UsdPrimeRequest
) => vaultFlowKey(context.vault, `usd-prime-${action}:${requestKey(request)}`, context.account);

/**
 * What an open request waits for, or null for one that waits on nothing DiversiFi does: settled, handed back, or held
 * aside while its wallet is frozen, which its own line explains. A screened deposit cannot pass its check while deposits
 * are off, since the check hands it to the vault's own deposit request. A withdrawal also says whether today's cash
 * covers it (`UsdPrimeRequest.cashShortfall`), where that is known, and that it "may need up to" a figure that counts
 * withdrawals waiting to be checked ahead of it whole, which may need nothing more.
 */
const whatItWaitsFor = (
  request: UsdPrimeRequest,
  state: UsdPrimeState,
  inAsset: (value: bigint) => string
) => {
  const isScreening = request.status === 'screening';
  if (!isScreening && request.status !== 'queued') return null;
  if (request.direction === 'deposit') {
    if (!isScreening) return 'Waits for DiversiFi to settle it.';
    return state.depositsOpen
      ? 'Waits for DiversiFi to check it, then to settle it.'
      : 'Waits for deposits to reopen, then for DiversiFi to check it and settle it.';
  }
  const steps = isScreening ? 'DiversiFi to check it, then to settle it' : 'DiversiFi to settle it';
  const shortfall = request.cashShortfall;
  if (shortfall == null) return `Waits for ${steps}.`;
  if (shortfall.assets === 0n) return `Waits for ${steps}; today’s cash covers it.`;
  return shortfall.isUpperBound ? (
    <>
      Waits for {steps}, and may need up to{' '}
      <span className={s.mono}>{inAsset(shortfall.assets)}</span> more cash.
    </>
  ) : (
    <>
      Waits for {steps} and for <span className={s.mono}>{inAsset(shortfall.assets)}</span> more
      cash.
    </>
  );
};

/** One of the wallet's requests, with what it can still do about it. */
function RequestRow({
  request,
  vault,
  state,
  context,
}: {
  request: UsdPrimeRequest;
  vault: VaultSnapshot;
  state: UsdPrimeState;
  context: VaultStepContext;
}) {
  const isDeposit = request.direction === 'deposit';
  const inRequestToken = (value: bigint) =>
    isDeposit
      ? formatUnitsWithSymbol(value, vault.assetDecimals, vault.assetSymbol)
      : formatUnitsWithSymbol(value, vault.shareDecimals, vault.symbol);
  // A request a screener passed into the vault is shown as the wallet made it: what it asked for, with the screening
  // fee kept from it, not only what reached the vault's queue after the fee.
  const screening = request.screening;
  const amount = inRequestToken(screening?.requested ?? request.amount);
  const inAsset = (value: bigint) =>
    formatUnitsWithSymbol(value, vault.assetDecimals, vault.assetSymbol);
  const walletFrozen = state.wallet?.isFrozen ?? false;
  const waitsFor = whatItWaitsFor(request, state, inAsset);
  return (
    <li
      className={s.request}
      data-testid="usd-prime-request"
      data-request-key={requestKey(request)}
      data-status={request.status}
    >
      <div className={s.requestHead}>
        <span className={s.requestTitle}>
          {isDeposit ? 'Deposit' : 'Withdrawal'} of <span className={s.mono}>{amount}</span>
          {request.checked ? ', checked' : ''}
        </span>
        <span className={s.status} data-testid="usd-prime-request-status">
          {usdPrimeStatusWords(request)}
        </span>
      </div>
      <p className={s.small}>
        {request.timeIsQueueEntry ? 'Joined the vault’s queue' : 'Requested'}{' '}
        <span data-testid="usd-prime-request-time">{formatChainMoment(request.requestedAt)}</span>
        {(request.status === 'screening' || request.status === 'queued') &&
          `, waiting ${elapsed(state.chainTime > request.requestedAt ? state.chainTime - request.requestedAt : 0n)} so far`}
        . Most it accepts in fees:{' '}
        <span className={s.mono} data-testid="usd-prime-request-max-fee">
          {formatExactUnitsWithSymbol(
            screening?.maxFee ?? request.maxFee,
            vault.assetDecimals,
            vault.assetSymbol
          )}
        </span>
        {screening != null && ' in all, screening included'}.
      </p>
      {screening != null && request.place === 'vault' && (
        <p data-testid="usd-prime-request-screening">
          Passed screening: a screening fee of{' '}
          <span className={s.mono}>{inRequestToken(screening.fee)}</span> was kept, and{' '}
          <span className={s.mono}>{inRequestToken(request.amount)}</span> entered the vault’s
          queue.
        </p>
      )}
      {request.ahead != null && (
        <p data-testid="usd-prime-request-ahead">
          {request.ahead === 0n ? (
            request.status === 'screening' ? (
              'Nothing is ahead of it: it is the next to be checked.'
            ) : (
              'Nothing is ahead of it: it is next in the vault’s queue.'
            )
          ) : (
            <>
              Ahead of it: <span className={s.mono}>{inRequestToken(request.ahead)}</span>
              {request.status === 'screening'
                ? ' waiting to be checked.'
                : ' in the vault’s queue.'}
            </>
          )}
        </p>
      )}
      {!isDeposit && request.valueInAssets != null && (
        <p data-testid="usd-prime-request-value">
          Worth <span className={s.mono}>{inAsset(request.valueInAssets)}</span> today.
        </p>
      )}
      {waitsFor != null && <p data-testid="usd-prime-request-waits-for">{waitsFor}</p>}
      {request.status === 'settled' && (
        <p>
          {isDeposit
            ? `Issued ${formatUnitsWithSymbol(request.result, vault.shareDecimals, vault.symbol)}`
            : `Set aside ${inAsset(request.result)} for you`}
          , after {screening != null ? 'vault ' : ''}fees of{' '}
          <span className={s.mono}>{inAsset(request.feePaid)}</span>
          {screening != null && ' and the screening fee above'}.
          {/*
           * The vault pools a wallet's settled requests into one claim per side and keeps no per-request claimed mark,
           * so a settled request reads as claimed once nothing is left to claim on its side. A frozen wallet reads
           * nothing claimable, so it is told neither.
           */}
          {walletFrozen
            ? ''
            : (isDeposit
                  ? (state.wallet?.claimableDepositShares ?? 0n)
                  : (state.wallet?.claimableRedeemAssets ?? 0n)) > 0n
              ? ' Claim it above.'
              : ' Claimed.'}
        </p>
      )}
      {request.status === 'returned' && (
        <p data-testid="usd-prime-request-returned">
          {request.place === 'vault'
            ? 'Settlement handed it back: the fees due then were above its maximum fee.'
            : `Screening handed it back with no screening fee: its maximum fee was below the fees, or after the screening fee it would have been under the vault’s minimum ${isDeposit ? 'deposit' : 'withdrawal'}, which DiversiFi can raise while a request waits.`}
        </p>
      )}
      {request.status === 'rejected' && request.feePaid > 0n && (
        <p data-testid="usd-prime-request-rejected">
          Screening fee kept: <span className={s.mono}>{inAsset(request.feePaid)}</span>. The rest
          was returned to you.
        </p>
      )}
      {request.status === 'rejected' && !isDeposit && (screening?.fee ?? 0n) > 0n && (
        <p data-testid="usd-prime-request-rejected-fee">
          Screening fee kept, in shares:{' '}
          <span className={s.mono}>{inRequestToken(screening?.fee ?? 0n)}</span>. The rest were
          returned to you.
        </p>
      )}
      {request.status === 'frozen' && (
        <p data-testid="usd-prime-request-frozen">
          {walletFrozen
            ? 'Nothing can happen to it while this wallet is frozen. It is not lost, and it waits outside the queue so it holds up no one.'
            : 'This wallet is no longer frozen, so the request can go back to the end of the queue.'}
        </p>
      )}
      {showsCancel(request, walletFrozen) && (
        <VaultActionButton
          testId="usd-prime-request-cancel"
          label="Cancel request"
          flowKey={requestFlowKey(context, 'cancel', request)}
          steps={[
            usdPrimeCancelStep(context, request, state.depositScreener, state.withdrawalScreener),
          ]}
        />
      )}
      {request.status === 'frozen' && !walletFrozen && (
        <VaultActionButton
          testId="usd-prime-request-requeue"
          label="Send back to the queue"
          flowKey={requestFlowKey(context, 'requeue', request)}
          steps={[
            usdPrimeRequeueStep(context, request, state.depositScreener, state.withdrawalScreener),
          ]}
        />
      )}
    </li>
  );
}

/** What the wallet can collect at the vault and the deposit screener. */
function ClaimsCard({
  vault,
  state,
  context,
}: {
  vault: VaultSnapshot;
  state: UsdPrimeState;
  context: VaultStepContext;
}) {
  const wallet = state.wallet;
  if (wallet == null) return null;
  const inAsset = (value: bigint) =>
    formatUnitsWithSymbol(value, vault.assetDecimals, vault.assetSymbol);
  // While frozen the vault reads its claimable shares and USDC as zero, so what is ready is said by what was settled:
  // the deposits' USDC and the withdrawals' shares.
  const nothing =
    wallet.claimableDepositAssets === 0n &&
    wallet.claimableRedeemShares === 0n &&
    wallet.returnedAssets === 0n &&
    wallet.refundable === 0n;
  return (
    <div className={s.panel} data-testid="usd-prime-claims">
      <div className="rail">
        <span>READY TO COLLECT</span>
      </div>
      {nothing && <p className={s.note}>Nothing is ready to collect.</p>}
      {wallet.isFrozen && !nothing && (
        <p className={s.note}>
          This wallet is frozen, so it can’t collect until DiversiFi unfreezes it. Nothing here is
          lost.
        </p>
      )}
      <dl className={s.figures}>
        {wallet.claimableDepositShares > 0n && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Figure
              label="Shares from settled deposits"
              value={formatUnitsWithSymbol(
                wallet.claimableDepositShares,
                vault.shareDecimals,
                vault.symbol
              )}
              testId="usd-prime-claimable-shares"
            />
            {!wallet.isFrozen && (
              <VaultActionButton
                testId="usd-prime-claim-shares"
                flowKey={vaultFlowKey(context.vault, 'usd-prime-claim-shares', context.account)}
                label="Claim shares"
                steps={[usdPrimeClaimSharesStep(context, wallet.claimableDepositAssets)]}
              />
            )}
          </div>
        )}
        {wallet.isFrozen &&
          wallet.claimableDepositShares === 0n &&
          wallet.claimableDepositAssets > 0n && (
            <Figure
              label="Settled deposits"
              value={inAsset(wallet.claimableDepositAssets)}
              detail="Their shares show once DiversiFi unfreezes this wallet."
              testId="usd-prime-claimable-frozen-deposits"
            />
          )}
        {wallet.isFrozen &&
          wallet.claimableRedeemAssets === 0n &&
          wallet.claimableRedeemShares > 0n && (
            <Figure
              label="Settled withdrawals"
              value={formatUnitsWithSymbol(
                wallet.claimableRedeemShares,
                vault.shareDecimals,
                vault.symbol
              )}
              detail={`Their ${vault.assetSymbol} shows once DiversiFi unfreezes this wallet.`}
              testId="usd-prime-claimable-frozen-withdrawals"
            />
          )}
        {wallet.claimableRedeemAssets > 0n && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Figure
              label={`${vault.assetSymbol} from settled withdrawals`}
              value={inAsset(wallet.claimableRedeemAssets)}
              testId="usd-prime-claimable-assets"
            />
            {!wallet.isFrozen && (
              <VaultActionButton
                testId="usd-prime-claim-assets"
                flowKey={vaultFlowKey(context.vault, 'usd-prime-claim-assets', context.account)}
                label={`Claim ${vault.assetSymbol}`}
                steps={[usdPrimeClaimAssetsStep(context, wallet.claimableRedeemShares)]}
              />
            )}
          </div>
        )}
        {wallet.returnedAssets > 0n && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Figure
              label="Returned deposits"
              value={inAsset(wallet.returnedAssets)}
              detail="Handed back because fees went above their maximum, and not sent straight to you."
              testId="usd-prime-returned"
            />
            {!wallet.isFrozen && (
              <VaultActionButton
                testId="usd-prime-claim-returned"
                flowKey={vaultFlowKey(context.vault, 'usd-prime-claim-returned', context.account)}
                label={`Collect ${vault.assetSymbol}`}
                steps={[usdPrimeClaimReturnedStep(context)]}
              />
            )}
          </div>
        )}
        {wallet.refundable > 0n && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Figure
              label="Refunds from screening"
              value={inAsset(wallet.refundable)}
              detail="From checked deposits handed back or turned down, not sent straight to you."
              testId="usd-prime-refundable"
            />
            <VaultActionButton
              testId="usd-prime-claim-refund"
              flowKey={vaultFlowKey(context.vault, 'usd-prime-claim-refund', context.account)}
              label={`Collect ${vault.assetSymbol}`}
              steps={[usdPrimeClaimRefundStep(context, state.depositScreener)]}
            />
          </div>
        )}
      </dl>
    </div>
  );
}

/**
 * USD Prime's part of the vault info bar at the top of its page: anything holding requests up, and behind an Expand
 * details button the fee figures and the route a screened wallet's requests take.
 *
 * Plain version: what the vault charges, and how your asks are handled, shown with the vault's other figures.
 */
export function UsdPrimeVaultInfo({
  entry,
  vault,
  state,
  outlook,
  warning,
}: {
  entry: VaultEntry;
  vault: VaultSnapshot;
  state: UsdPrimeState;
  /** With the figures of the block it was read at, which may be older than `vault` and `state`. */
  outlook: UsdPrimeOutlookRead | null | undefined;
  warning: LossWarning | undefined;
}) {
  const wallet = state.wallet;
  const inAsset = (value: bigint) =>
    formatUnitsWithSymbol(value, vault.assetDecimals, vault.assetSymbol);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const changes = outlook == null ? undefined : describeScheduledChanges(outlook);
  const scheduledLoss = outlook?.state.depositsOpen === false ? warning?.scheduled : undefined;
  return (
    <>
      <details
        className={s.infoDetails}
        open={detailsOpen}
        onToggle={(event) => setDetailsOpen(event.currentTarget.open)}
        data-testid="vault-info-details"
      >
        <summary className={s.expandButton}>
          {detailsOpen ? 'Hide details' : 'Expand details'}
        </summary>
        <dl className={`${s.figures} ${s.infoFigures}`} data-testid="usd-prime-fees">
          <Figure
            label="Deposit fee"
            value={formatWadPercent(state.fees.depositFeeWad)}
            detail={
              state.fees.flatDepositFee > 0n ? `plus ${inAsset(state.fees.flatDepositFee)}` : null
            }
            testId="usd-prime-deposit-fee"
          />
          <Figure
            label="Withdrawal fee"
            value={formatWadPercent(state.fees.withdrawalFeeWad)}
            detail={
              state.fees.flatWithdrawalFee > 0n
                ? `plus ${inAsset(state.fees.flatWithdrawalFee)}`
                : `Taken from the ${vault.assetSymbol} paid out`
            }
            testId="usd-prime-withdrawal-fee"
          />
          <Figure
            label="Performance fee"
            value={formatWadPercent(state.fees.performanceFeeWad)}
            detail="Of gains above the previous high"
            testId="usd-prime-performance-fee"
          />
          <Figure
            label="Screening fee"
            value={inAsset(state.depositScreeningFee)}
            detail="Checked deposits only; withdrawals pay their own"
            testId="usd-prime-screening-fee"
          />
        </dl>
        {/* Read only once the section is open, so the pie costs a closed page nothing. */}
        {detailsOpen && entry.lens != null && (
          <UsdPrimeInvestments entry={entry} lens={entry.lens} vault={vault} />
        )}
        {detailsOpen && <ShareValueMoves vault={vault} />}
        <RouteNotice
          state={state}
          assetSymbol={vault.assetSymbol}
          assetDecimals={vault.assetDecimals}
          shareSymbol={vault.symbol}
          shareDecimals={vault.shareDecimals}
        />
      </details>
      {wallet?.isFrozen && (
        <p className={s.crit} data-testid="usd-prime-frozen">
          This wallet is frozen at this vault for compliance. It can’t move its shares, make or
          cancel requests, or collect anything until DiversiFi unfreezes it. Nothing it holds can be
          taken from it.
        </p>
      )}
      {state.venueUnreadable && (
        <p className={s.crit} data-testid="usd-prime-venue-unreadable">
          The vault can’t read its balance at Aave right now, so the value and share price on this
          page count that money as zero and read far too low. Nothing is lost: DiversiFi settles no
          deposit or withdrawal until the balance reads again, so nobody is paid at the wrong price.
        </p>
      )}
      {changes != null && (
        <LineWithTip
          text={changes.title}
          tipLabel="About the scheduled changes"
          testId="usd-prime-scheduled-changes"
          className={s.noteFg}
        >
          {changes.changes.map(({ key, when, words }) => (
            <span key={key} data-testid="usd-prime-scheduled-change">
              {when}: {words}
            </span>
          ))}
          <span>Any of them can still be cancelled until it runs.</span>
        </LineWithTip>
      )}
      {!state.depositsOpen && (
        <LineWithTip
          text={
            scheduledLoss == null
              ? 'Deposits are off'
              : `Deposits are off until ${scheduledLoss.canLandNow ? 'it lands' : 'then'}`
          }
          tipLabel="About deposits being off"
          testId="usd-prime-deposits-closed"
          className={s.warn}
        >
          <span>
            DiversiFi keeps deposits off while it writes a loss into the share value, and switches
            them on when it is ready to take money.
          </span>
          <span>Withdrawal requests stay open, and requests already made stay in their queue.</span>
        </LineWithTip>
      )}
    </>
  );
}

export default function UsdPrimeVaultActions({
  entry,
  vault,
}: {
  entry: VaultEntry;
  vault: VaultSnapshot;
}) {
  const client = usePublicClient({ chainId: chain.id });
  const { address } = useAccount();
  const state = vault.requests?.kind === 'usd-prime' ? vault.requests.usdPrime : undefined;
  if (state == null) {
    return (
      <p className={s.note} data-testid="usd-prime-loading">
        Reading the vault’s fees and your requests.
      </p>
    );
  }
  const wallet = state.wallet;
  const context: VaultStepContext | null =
    wallet == null
      ? null
      : {
          vault: entry.address,
          kind: entry.kind,
          account: wallet.account,
          client,
          shareSymbol: vault.symbol,
          assetSymbol: vault.assetSymbol,
        };
  const openRequests = wallet?.requests.filter((request) => OPEN_STATUSES.includes(request.status));
  // A withdrawal held aside while its wallet is frozen stands at no step.
  const movingWithdrawals = (openRequests ?? []).filter(
    (request) => request.direction === 'withdrawal' && request.status !== 'frozen'
  );

  return (
    <div
      className={s.section}
      style={{ gap: 24 }}
      data-testid="usd-prime-actions"
      data-route={wallet == null ? undefined : wallet.isWhitelisted ? 'vault' : 'screened'}
    >
      {/* The request forms come first, right below the vault info bar. */}
      <div className={`${s.grid2} ${s.requestForms}`}>
        <UsdPrimeRequestForm
          entry={entry}
          vault={vault}
          state={state}
          context={context}
          direction="deposit"
        />
        <UsdPrimeRequestForm
          entry={entry}
          vault={vault}
          state={state}
          context={context}
          direction="withdrawal"
        />
      </div>

      {context != null && <ClaimsCard vault={vault} state={state} context={context} />}

      <Section label="Your requests">
        {context == null || wallet == null ? (
          <p className={s.note} data-testid="usd-prime-requests-unread">
            {address == null
              ? 'Connect a wallet to see your requests.'
              : 'Reading this wallet’s requests.'}
          </p>
        ) : wallet.requests.length === 0 ? (
          <p className={s.note} data-testid="usd-prime-no-requests">
            This wallet has made no requests here.
          </p>
        ) : (
          <div className={s.section} style={{ gap: 12 }}>
            <p className={s.small}>
              {openRequests?.length ?? 0} open. Requests are processed in the order they joined
              their queue.
            </p>
            <ul className={s.requests} data-testid="usd-prime-requests">
              {wallet.requests.map((request) => (
                <RequestRow
                  key={requestKey(request)}
                  request={request}
                  vault={vault}
                  state={state}
                  context={context}
                />
              ))}
            </ul>
            {!wallet.complete && (
              <p className={s.small}>Only the most recent requests of each kind are listed.</p>
            )}
          </div>
        )}
      </Section>

      <Section label="How a withdrawal works">
        <div data-testid="vault-withdrawal-steps">
          <WithdrawalSteps
            picture={usdPrimeWithdrawal({
              assetSymbol: vault.assetSymbol,
              shareSymbol: vault.symbol,
              estimatedReadySeconds: entry.estimatedReadySeconds,
              // A wallet not connected yet may not be on the approved list, so the steps show the route the forms
              // above count for it (docs/decisions/2026-12-28-usd-prime-withdrawal-steps-show-the-check-before-a-wallet-connects.md).
              nextRequestScreened: !wallet?.isWhitelisted,
              withdrawals: movingWithdrawals.map((request) => ({
                screened: request.screened,
                waitingToBeChecked: request.place !== 'vault',
                cancelShown: showsCancel(request, wallet?.isFrozen ?? false),
              })),
              heldAside: (openRequests ?? []).some(
                (request) => request.direction === 'withdrawal' && request.status === 'frozen'
              ),
              hasClaimable: (wallet?.claimableRedeemShares ?? 0n) > 0n,
            })}
          />
        </div>
      </Section>
    </div>
  );
}
