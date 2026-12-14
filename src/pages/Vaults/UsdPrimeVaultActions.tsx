import { useCallback, useEffect, useState } from 'react';

import InfoTip from '@/design/InfoTip';
import { type Address, formatUnits, parseUnits } from 'viem';
import { useAccount, usePublicClient, useWalletClient } from 'wagmi';

import { chain } from '@/constants/chain';
import type { VaultEntry } from '@/constants/vaults';

import { useUsdPrimeFeeQuote } from '@/hooks/Vaults/useUsdPrimeFeeQuote';
import { useVaultTransaction, useWalletNetwork } from '@/hooks/Vaults/useVaultTransaction';
import type { VaultSnapshot } from '@/hooks/Vaults/useVaults';

import {
  amountAgainstHeld,
  describeWait,
  formatChainMoment,
  formatHeldAmount,
  formatUnitsWithSymbol,
  formatWadPercent,
  parseAmountInput,
} from '@/lib/vaults/amounts';
import { type VaultStep, type VaultStepContext, vaultFailureMessage } from '@/lib/vaults/steps';
import {
  defaultMaxFee,
  OPEN_STATUSES,
  USD_PRIME_STATUS_WORDS,
  type UsdPrimeRequest,
  type UsdPrimeState,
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
import Section from './Section';
import TokenName from './TokenName';
import UsdPrimeInvestments from './UsdPrimeInvestments';
import WithdrawalSteps from './WithdrawalSteps';
import s from './vaults.module.css';

/*
 * The USD Prime Vault's actions on its page, ported from v2-interface's `pages/Vaults/UsdPrimeVaultActions.tsx` with
 * the same rules and test ids, drawn in the DiversiFi app design, with this app's own words on the request forms. Every deposit and withdrawal is a request the
 * operator settles later at that moment's price, each with a maximum fee: if the fees due when it is processed are
 * higher, the whole request is handed back. A whitelisted wallet requests at the vault itself; every other wallet at
 * a screening contract, which DiversiFi checks first and which charges a flat screening fee even when it turns a
 * request down. Claims always happen at the vault.
 *
 * Plain version: you ask to put money in or take it out, DiversiFi processes the asks in order, and you then collect
 * what you are owed here. Each ask says the most you are willing to pay in fees, and is given back untouched if fees
 * went higher.
 */

/** One-press action (claim, cancel, requeue), with its own failure line. */
function VaultActionButton({
  testId,
  label,
  steps,
}: {
  testId: string;
  label: string;
  steps: VaultStep[];
}) {
  const signer = useWalletClient();
  const network = useWalletNetwork();
  const flow = useVaultTransaction();
  const busy = flow.isRunning;
  const offersNetworkSwitch = network.isWrongNetwork && !busy;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <button
        type="button"
        className={`btn btn-secondary ${s.smallButton}`}
        onClick={
          offersNetworkSwitch
            ? network.switchToAppChain
            : () => signer.data != null && void flow.start(steps, signer.data)
        }
        disabled={offersNetworkSwitch ? network.isSwitching : busy || signer.data == null}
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

/** The route a screened wallet's requests take, and what it costs; nothing for a whitelisted wallet. */
function RouteNotice({
  state,
  assetSymbol,
  assetDecimals,
  shareSymbol,
  shareDecimals,
}: RouteNoticeProps) {
  const wallet = state.wallet;
  if (wallet == null) {
    return (
      <p className={s.note} data-testid="usd-prime-route">
        Connect a wallet to see how your requests are handled.
      </p>
    );
  }
  // A whitelisted wallet's requests go straight into the vault's queue, with nothing to explain.
  if (wallet.isWhitelisted) return null;
  return (
    <p className={s.noteFg} data-testid="usd-prime-route" data-route="screened">
      DiversiFi checks every request from this wallet before it enters the vault’s queue. Each
      checked deposit costs a screening fee of{' '}
      {formatUnitsWithSymbol(state.depositScreeningFee, assetDecimals, assetSymbol)} and each
      checked withdrawal{' '}
      {formatUnitsWithSymbol(state.withdrawalScreeningFee, assetDecimals, assetSymbol)}, taken even
      if the request is turned down. Checked deposits start at{' '}
      {formatUnitsWithSymbol(
        state.minimumDeposit + state.depositScreeningFee,
        assetDecimals,
        assetSymbol
      )}{' '}
      and checked withdrawals at{' '}
      {formatUnitsWithSymbol(
        state.minimumRedeemShares + state.withdrawalScreeningFeeShares,
        shareDecimals,
        shareSymbol
      )}
      , the vault’s minimums plus the screening fee. You can cancel a request until it has been
      checked.
    </p>
  );
}

const SHARE_LOGO = '/brand/usd-prime-share.svg';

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
  const screened = wallet != null && !wallet.isWhitelisted;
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
  // What Max picked, to the last unit, sent as it was picked while the field shows it rounded to two decimals, so a
  // balance read again later changes neither the quote nor the request.
  const [maxUnits, setMaxUnits] = useState<bigint>();
  const [maxFeeText, setMaxFeeText] = useState('');
  const [maxFeeEdited, setMaxFeeEdited] = useState(false);
  const [maxFeeOpen, setMaxFeeOpen] = useState(false);
  const { address } = useAccount();
  const signer = useWalletClient();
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
  const picked = maxUnits ?? parsed;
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
    setMaxUnits(undefined);
    setMaxFeeEdited(false);
    setMaxFeeOpen(false);
  }, []);
  const flow = useVaultTransaction({ onSucceeded: clear });
  const busy = flow.isRunning;

  const shownBalance = balance == null ? '-' : formatHeldAmount(balance, tokenDecimals);
  const fixedRefusal = requestRefusal(state, direction);
  const blocker =
    address == null
      ? 'Connect a wallet first.'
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
                  : feeQuote.quote.total >= feeQuote.quote.grossAssets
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
  const steps: VaultStep[] =
    context == null || units == null || maxFee == null || blocker != null
      ? []
      : [
          ...(needsApproval
            ? [
                usdPrimeApprovalStep(
                  context,
                  isDeposit ? vault.asset : entry.address,
                  target,
                  units,
                  isDeposit ? vault.assetSymbol : vault.symbol,
                  isDeposit ? undefined : 'your share approval'
                ),
              ]
            : []),
          isDeposit
            ? usdPrimeRequestDepositStep(context, target, screened, units, maxFee)
            : usdPrimeRequestRedeemStep(context, target, screened, units, maxFee),
        ];
  const label = needsApproval ? `Approve and ${actionLabel.toLowerCase()}` : actionLabel;
  const offersNetworkSwitch = network.isWrongNetwork && !busy;
  const failure = flow.failure == null ? null : vaultFailureMessage(flow.failure);
  const inAsset = (value: bigint | undefined) =>
    formatUnitsWithSymbol(value, vault.assetDecimals, vault.assetSymbol);

  const run = async () => {
    if (signer.data == null || steps.length === 0) return;
    await flow.start(steps, signer.data);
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
            setMaxUnits(undefined);
            setAmount(event.target.value);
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
            setMaxUnits(balance);
            setAmount(formatHeldAmount(balance, tokenDecimals).replace(/,/g, ''));
          }}
        >
          Max
        </button>
      </div>
      <AmountReading parsed={typed} />
      {againstHeld.note != null && maxUnits == null && (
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
              Fees can rise before your request is settled, so the fee at settlement may be higher.
              If it is above your max fee, your whole request is handed back to you, untouched
              {screened ? ' and with no screening fee' : ''}.
            </span>
            {screened && quote != null && (
              <span>
                Includes a {inAsset(quote.screeningFee)} screening fee, kept even if the request is
                turned down.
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
                    {inAsset(maxFee)}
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
      {network.isWrongNetwork && (
        <p className={s.small}>
          Your wallet is on another network. Switch it to {network.appChainName} to{' '}
          {actionLabel.toLowerCase()}.
        </p>
      )}
      {blocker != null && (
        <p className={s.small} data-testid={`${testId}-blocker`}>
          {blocker}
        </p>
      )}
      {needsApproval && blocker == null && units != null && (
        <p className={s.small} data-testid={`${testId}-approval`}>
          Your wallet first approves exactly{' '}
          {formatUnitsWithSymbol(units, tokenDecimals, tokenSymbol)} for{' '}
          {screened ? 'the screening contract' : 'this vault'}, then sends the request.
        </p>
      )}
      {busy && <p className={s.small}>Waiting for your wallet and the network.</p>}
      {failure != null && (
        <p className={s.smallCrit} data-testid={`${testId}-failure`}>
          {failure}
        </p>
      )}
      <button
        type="button"
        className={`btn btn-primary ${s.actionButton}`}
        onClick={offersNetworkSwitch ? network.switchToAppChain : run}
        disabled={
          offersNetworkSwitch
            ? network.isSwitching
            : busy || steps.length === 0 || signer.data == null
        }
        aria-label={busy ? `${actionLabel} pending` : undefined}
        data-testid={`${testId}-submit`}
      >
        {busy ? 'waiting…' : offersNetworkSwitch ? `Switch to ${network.appChainName}` : label}
      </button>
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

/** One of the wallet's requests, with what it can still do about it. */
/** Whether a request's row offers Cancel now, which the withdrawal guide follows too: never while its wallet is frozen. */
const showsCancel = (request: UsdPrimeRequest, walletFrozen: boolean) =>
  request.canCancel && !walletFrozen;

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
  const placeName =
    request.place === 'vault' ? 'vault' : isDeposit ? 'deposit-screener' : 'withdrawal-screener';
  const key = `${placeName}-${request.direction}-${request.id.toString()}`;
  const walletFrozen = state.wallet?.isFrozen ?? false;
  return (
    <li
      className={s.request}
      data-testid="usd-prime-request"
      data-request-key={key}
      data-status={request.status}
    >
      <div className={s.requestHead}>
        <span className={s.requestTitle}>
          {isDeposit ? 'Deposit' : 'Withdrawal'} of <span className={s.mono}>{amount}</span>
          {request.checked ? ', checked' : ''}
        </span>
        <span className={s.status} data-testid="usd-prime-request-status">
          {USD_PRIME_STATUS_WORDS[request.status]}
        </span>
      </div>
      <p className={s.small}>
        {request.timeIsQueueEntry ? 'Joined the vault’s queue' : 'Requested'}{' '}
        <span data-testid="usd-prime-request-time">{formatChainMoment(request.requestedAt)}</span>
        {(request.status === 'screening' || request.status === 'queued') &&
          `, waiting ${elapsed(state.chainTime > request.requestedAt ? state.chainTime - request.requestedAt : 0n)} so far`}
        . Most it accepts in fees:{' '}
        <span className={s.mono}>{inAsset(screening?.maxFee ?? request.maxFee)}</span>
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
          steps={[
            usdPrimeCancelStep(context, request, state.depositScreener, state.withdrawalScreener),
          ]}
        />
      )}
      {request.status === 'frozen' && !walletFrozen && (
        <VaultActionButton
          testId="usd-prime-request-requeue"
          label="Send back to the queue"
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
}: {
  entry: VaultEntry;
  vault: VaultSnapshot;
  state: UsdPrimeState;
}) {
  const wallet = state.wallet;
  const inAsset = (value: bigint) =>
    formatUnitsWithSymbol(value, vault.assetDecimals, vault.assetSymbol);
  const [detailsOpen, setDetailsOpen] = useState(false);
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
      {!state.depositsOpen && (
        <p className={s.warn} data-testid="usd-prime-deposits-closed">
          Deposits are switched off at this vault right now: DiversiFi keeps them off while it
          writes a loss into the share price, and switches them on when it is ready to take money.
          Withdrawal requests are open, and requests already made stay in their queue.
        </p>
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
  const cancelShown = (requests: UsdPrimeRequest[]) =>
    requests.map((request) => showsCancel(request, wallet?.isFrozen ?? false));

  return (
    <div
      className={s.section}
      style={{ gap: 24 }}
      data-testid="usd-prime-actions"
      data-route={wallet == null ? undefined : wallet.isWhitelisted ? 'vault' : 'screened'}
    >
      {/* The request forms come first, right below the vault info bar. */}
      <div className={s.grid2}>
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
          <p className={s.note}>Connect a wallet to see your requests.</p>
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
                  key={`${request.place}-${request.direction}-${request.id.toString()}`}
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
              // The guide follows the wallet's withdrawals where it has some, so it agrees with their rows and Cancel
              // buttons, and its whitelist, which only decides the route of the next request, otherwise.
              screened:
                movingWithdrawals.length > 0
                  ? movingWithdrawals.some((request) => request.screened)
                  : wallet != null && !wallet.isWhitelisted,
              cancelShownWaitingToBeChecked: cancelShown(
                movingWithdrawals.filter((request) => request.place !== 'vault')
              ),
              cancelShownInVaultQueue: cancelShown(
                movingWithdrawals.filter((request) => request.place === 'vault')
              ),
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
