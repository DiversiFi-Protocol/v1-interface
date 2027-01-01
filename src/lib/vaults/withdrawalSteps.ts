import { describeWait, formatChainMoment } from './amounts';
import type { QueueTiming } from './queueTiming';
import type { QueuedWithdrawal } from './requests';

/**
 * The step picture of a slow withdrawal: the four steps money takes back to the wallet when it cannot leave at once,
 * who acts at each one, where the holder is, how long the wait typically is and at worst, whether the amount still
 * earns while it waits, and whether the request can be cancelled. Ported from v2-interface's `lib/withdrawalSteps.ts`
 * (the Vaults page's pictures; its savings fund pictures belong to other sections). Every sentence says what the contracts do, and a time nobody
 * publishes is said to be unpublished rather than guessed.
 *
 * Plain version: when getting money back takes time, this lists the steps, marks the one you are on, and says how
 * long it usually takes and how long it can take.
 */

/** The four steps, in order: ask, wait, the amount is set aside, take it. */
export type WithdrawalStepKey = 'request' | 'settlement' | 'settled' | 'claim';

export type WithdrawalStep = {
  key: WithdrawalStepKey;
  title: string;
  /** Who acts at this step. */
  actor: string;
  /** How long the step takes, in a few words. */
  timing: string;
  detail: string;
  /** Whether the step can be undone; undefined where there is nothing to undo or the requests at it differ. */
  cancellable?: boolean;
};

export type WithdrawalPicture = {
  steps: WithdrawalStep[];
  /** The steps the holder is on now: more than one when requests stand at different steps. */
  here: WithdrawalStepKey[];
  typicalWait: string;
  worstWait: string;
  earning: string;
  cancelling: string;
};

/** "about 25 minutes" after a request, or "at once" for a vault that settles in the same block. */
const afterRequest = (seconds: number) =>
  seconds <= 0 ? 'at once' : `${describeWait(seconds)} after the request`;

const capitalised = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Where a holder stands at a request-then-claim vault, from what the vault reports for them: a
 * settled request is ready to claim, a pending one waits for settlement, and with nothing either
 * way the holder is at the start.
 */
const requestVaultPosition = ({
  hasPending,
  hasClaimable,
}: {
  hasPending: boolean;
  hasClaimable: boolean;
}): WithdrawalStepKey[] => {
  const here: WithdrawalStepKey[] = [];
  if (hasPending) here.push('settlement');
  if (hasClaimable) here.push('claim');
  return here.length === 0 ? ['request'] : here;
};

const STANDARD_HAS_NO_CANCEL = 'Can’t be cancelled once sent.';

/**
 * A withdrawal at a request-then-claim (ERC-7540) vault on the Vaults page.
 *
 * The standard publishes no settlement time and no settlement event, so the typical wait is our
 * hand-set estimate from the vault list where it sets one and is said to be unpublished where it
 * does not. Nothing on chain bounds the worst case. The vault prices a request when it settles it,
 * which is what the adapter's own explanation says of this kind.
 */
export const requestVaultWithdrawal = ({
  assetSymbol,
  shareSymbol,
  estimatedReadySeconds,
  hasPending,
  hasClaimable,
}: {
  assetSymbol: string;
  shareSymbol: string;
  estimatedReadySeconds?: number;
  hasPending: boolean;
  hasClaimable: boolean;
}): WithdrawalPicture => ({
  steps: [
    {
      key: 'request',
      title: 'Request',
      actor: 'You',
      timing: 'One transaction',
      detail: `Your ${shareSymbol} shares leave your wallet and wait with the vault.`,
      cancellable: false,
    },
    {
      key: 'settlement',
      title: 'Waiting for settlement',
      actor: 'The vault',
      timing:
        estimatedReadySeconds == null
          ? 'Not published'
          : `${capitalised(describeWait(estimatedReadySeconds))}, our estimate`,
      detail: 'The vault settles the request when it chooses, at its share price of that moment.',
      cancellable: false,
    },
    {
      key: 'settled',
      title: 'Settled',
      actor: 'The vault',
      timing: 'When it settles',
      detail: `The ${assetSymbol} the request pays is fixed and set aside for you.`,
    },
    {
      key: 'claim',
      title: 'Claim',
      actor: 'You',
      timing: 'One transaction, any time',
      detail: `You claim the ${assetSymbol} on this page, into your wallet.`,
    },
  ],
  here: requestVaultPosition({ hasPending, hasClaimable }),
  typicalWait:
    estimatedReadySeconds == null
      ? 'Not published by this vault.'
      : `${capitalised(afterRequest(estimatedReadySeconds))}, by our own estimate, not a promise.`,
  worstWait:
    'No limit on chain: the vault decides when it settles, and nothing on chain makes it settle by any time.',
  earning: `It follows the share price until settled, then the ${assetSymbol} is fixed until you claim it.`,
  cancelling: STANDARD_HAS_NO_CANCEL,
});

/** One of the wallet's open USD Prime withdrawals, as its row shows it. */
export type UsdPrimeWithdrawalRow = {
  /** It came through the screening contract. */
  screened: boolean;
  /** It is still at the screening contract, not yet checked. */
  waitingToBeChecked: boolean;
  /** Its row shows Cancel now. */
  cancelShown: boolean;
};

/**
 * A withdrawal at the USD Prime Vault. Like any request-then-claim vault it is priced when it is
 * settled, but here DiversiFi's operator settles the queue, strictly in the order requests joined
 * it, and a wallet not on the approved list is checked first, at the withdrawal screening
 * contract. A request can be cancelled until it is settled (approved list) or until it is checked
 * (everyone else), by the same rule as deposits. DiversiFi gives one month as its settlement time,
 * which the steps say wherever the vault list sets no estimate of its own.
 *
 * For a checked wallet the check belongs to the first step, the last one at which a request can be cancelled, so a
 * request still waiting at the screening contract is shown there and the settlement step's "cannot be cancelled" only
 * ever marks a request that truly cannot be.
 *
 * The guide is drawn from the wallet's withdrawals as their rows show them, and from the route of its next request only
 * where it has none, so it never contradicts a row: a step says what the Cancel buttons of the requests at it say, and
 * says nothing where they differ; Cancelling gives the route's rule only while every request shares that route and
 * shows Cancel exactly as the rule says (not while the wallet is frozen or a request is held aside), and otherwise
 * points to each request's own button.
 */
export const usdPrimeWithdrawal = ({
  assetSymbol,
  shareSymbol,
  estimatedReadySeconds,
  nextRequestScreened,
  withdrawals,
  heldAside,
  hasClaimable,
}: {
  assetSymbol: string;
  shareSymbol: string;
  estimatedReadySeconds?: number;
  /** Whether the next request goes through the screening contract, as a new saver's does with no wallet connected. */
  nextRequestScreened: boolean;
  /** The wallet's withdrawals waiting to be checked or settled, as their rows show them. */
  withdrawals: UsdPrimeWithdrawalRow[];
  /** The wallet has a withdrawal held aside while it is frozen, which stands at no step until it is requeued. */
  heldAside: boolean;
  hasClaimable: boolean;
}): WithdrawalPicture => {
  const screened =
    withdrawals.length > 0
      ? withdrawals.some((withdrawal) => withdrawal.screened)
      : nextRequestScreened;
  const cancelShownWaitingToBeChecked = withdrawals
    .filter((withdrawal) => withdrawal.waitingToBeChecked)
    .map((withdrawal) => withdrawal.cancelShown);
  const cancelShownInVaultQueue = withdrawals
    .filter((withdrawal) => !withdrawal.waitingToBeChecked)
    .map((withdrawal) => withdrawal.cancelShown);
  const waitingToBeChecked = cancelShownWaitingToBeChecked.length > 0;
  const inVaultQueue = cancelShownInVaultQueue.length > 0;
  // By the route's rule, a direct request can be cancelled until it is settled, and a screened one until it is checked.
  // A request held aside is at no step and cannot be cancelled, so it never follows the rule.
  const routeRuleHolds =
    !heldAside &&
    withdrawals.every(
      (withdrawal) =>
        withdrawal.screened === screened &&
        withdrawal.cancelShown === (!withdrawal.screened || withdrawal.waitingToBeChecked)
    );
  const cancellableAt = (cancelShown: boolean[], routeRule: boolean) =>
    cancelShown.length === 0
      ? routeRule
      : cancelShown.every(Boolean)
        ? true
        : cancelShown.some(Boolean)
          ? undefined
          : false;
  const standard = requestVaultWithdrawal({
    assetSymbol,
    shareSymbol,
    estimatedReadySeconds,
    hasPending: inVaultQueue,
    hasClaimable,
  });
  const here = standard.here.filter((key) => key !== 'request');
  return {
    ...standard,
    here: waitingToBeChecked || (here.length === 0 && !heldAside) ? ['request', ...here] : here,
    steps: standard.steps.map((step) =>
      step.key === 'request'
        ? {
            ...step,
            ...(screened && {
              title: 'Request and check',
              actor: 'You, then DiversiFi',
              timing: 'One transaction, then the check',
            }),
            detail: screened
              ? `Your ${shareSymbol} shares go to the screening contract, and DiversiFi checks the request before it joins the vault’s queue. A screening fee is taken in shares, even if it is turned down.`
              : `Your ${shareSymbol} shares wait with the vault, in its queue.`,
            cancellable: cancellableAt(cancelShownWaitingToBeChecked, true),
          }
        : step.key === 'settlement'
          ? {
              ...step,
              actor: 'DiversiFi',
              ...(estimatedReadySeconds == null && { timing: 'One month' }),
              detail:
                'The vault operator settles the queue in the order requests joined as capital becomes available.',
              cancellable: cancellableAt(cancelShownInVaultQueue, !screened),
            }
          : step
    ),
    ...(estimatedReadySeconds == null && { typicalWait: 'One month after the request.' }),
    worstWait:
      'No limit on chain: DiversiFi decides when it settles, and nothing on chain makes it settle by any time.',
    cancelling: !routeRuleHolds
      ? 'Each request shows Cancel while it can still be cancelled.'
      : screened
        ? 'You can cancel until DiversiFi has checked the request, and get your shares back whole.'
        : 'You can cancel until the request is settled, and get your shares back whole.',
  };
};

/**
 * A withdrawal at a queued-withdrawal vault (stRAIL), from `requestWithdrawal` and `claimWithdrawal`.
 *
 * A request burns the shares for a fixed amount, which joins the queue; it is payable from the
 * start of the epoch after the one it was made in, once the vault's liquid asset covers it and
 * every request ahead of it (`isWithdrawalClaimable`). When liquid asset is short, anyone may
 * unlock staked asset, which Railgun holds for its lock time before anyone may claim it back.
 * Anyone may send the claim, and it always pays the request's receiver.
 *
 * The typical wait runs to the next epoch's start (or the holder's own oldest waiting request's
 * earliest payout), and the worst case adds the unlock time, which is still a floor: an unlock
 * nobody starts or claims back takes longer.
 */
export const queuedVaultWithdrawal = ({
  assetSymbol,
  shareSymbol,
  timing,
  chainTime,
  withdrawals,
}: {
  assetSymbol: string;
  shareSymbol: string;
  timing: QueueTiming | undefined;
  chainTime: bigint | undefined;
  /** The holder's unclaimed requests, oldest first, or undefined while they are not read or no wallet is on. */
  withdrawals: QueuedWithdrawal[] | undefined;
}): WithdrawalPicture => {
  const waiting = (withdrawals ?? []).filter((withdrawal) => !withdrawal.isClaimable);
  const ready = (withdrawals ?? []).filter((withdrawal) => withdrawal.isClaimable);
  const here: WithdrawalStepKey[] = [];
  if (waiting.length > 0) here.push('settlement');
  if (ready.length > 0) here.push('claim');

  // The holder's own oldest waiting request decides the wait; without one, a request made now.
  const payableFrom = waiting.length > 0 ? waiting[0].earliestPayableAt : timing?.nextEpochStartsAt;
  const isOwnDateUnread = waiting.length > 0 && payableFrom == null;
  const whose = waiting.length > 0 ? 'Your request is' : 'A request made now is';
  const typicalWait =
    payableFrom == null || chainTime == null
      ? isOwnDateUnread
        ? 'Your request’s payable date could not be read right now. It is read again shortly.'
        : 'The vault’s epoch dates could not be read right now. They are read again shortly.'
      : payableFrom > chainTime
        ? `${capitalised(describeWait(Number(payableFrom - chainTime)))}. ${whose} payable from ${formatChainMoment(payableFrom)}, when ${waiting.length > 0 ? 'its' : 'the next'} epoch starts, if the vault’s free ${assetSymbol} covers it then.`
        : `${whose} past its epoch’s start, so payable once the vault holds the ${assetSymbol}.`;
  const worstWait =
    timing == null || payableFrom == null || chainTime == null
      ? `When staked ${assetSymbol} must be unlocked, Railgun’s unlock time adds to the wait.`
      : `${capitalised(
          describeWait(
            Number((payableFrom > chainTime ? payableFrom - chainTime : 0n) + timing.unlockSeconds)
          )
        )}, if staked ${assetSymbol} must be unlocked to pay it.`;

  return {
    steps: [
      {
        key: 'request',
        title: 'Request',
        actor: 'You',
        timing: 'One transaction',
        detail: `Your ${shareSymbol} shares are burned now for a fixed amount of ${assetSymbol}, which joins the queue.`,
        cancellable: false,
      },
      {
        key: 'settlement',
        title: 'Waiting in the queue',
        actor: `Anyone, if ${assetSymbol} must be unlocked`,
        timing:
          payableFrom == null
            ? isOwnDateUnread
              ? 'Payable date not read yet'
              : 'Until the next epoch'
            : chainTime != null && payableFrom <= chainTime
              ? `Until the vault holds the ${assetSymbol}`
              : `Until ${formatChainMoment(payableFrom)}`,
        detail: `It waits for the next epoch, or longer if staked ${assetSymbol} must be unlocked.`,
        cancellable: false,
      },
      {
        key: 'settled',
        title: 'Payable',
        actor: 'Nobody: it happens on its own',
        timing: `Once the vault holds the ${assetSymbol}`,
        detail: `Payable once the epoch has started and the vault's free ${assetSymbol} covers this request and every one ahead of it.`,
      },
      {
        key: 'claim',
        title: 'Claim',
        actor: 'Anyone, paid to you',
        timing: 'One transaction, any time',
        detail: `Anyone may send the claim, and the ${assetSymbol} always goes to you. You can claim it on this page.`,
      },
    ],
    here: here.length === 0 ? ['request'] : here,
    typicalWait,
    worstWait,
    earning: `Nothing. The ${assetSymbol} amount is fixed when you request, and it earns nothing more while it waits.`,
    cancelling: 'Can’t be cancelled: your shares are burned when you ask.',
  };
};
