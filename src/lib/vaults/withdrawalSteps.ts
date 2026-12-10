import type { VaultKind } from '@/constants/vaults';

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
  /** Whether the step can be undone; undefined where there is nothing to undo. */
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
 * hand-set estimate from the vault list where it sets one (Stephen's ruling on A2-4) and is said to
 * be unpublished where it does not. Nothing on chain bounds the worst case. The vault prices a
 * request when it settles it, which is what the adapter's own explanation says of this kind.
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

/**
 * A withdrawal at the USD Prime Vault. Like any request-then-claim vault it is priced when it is
 * settled, but here DiversiFi's operator settles the queue, strictly in the order requests were
 * made, and a wallet not on the approved list is checked first, at the withdrawal screening
 * contract. A request can be cancelled until it is settled (approved list) or until it is checked
 * (everyone else), by the same rule as deposits.
 */
export const usdPrimeWithdrawal = ({
  assetSymbol,
  shareSymbol,
  estimatedReadySeconds,
  screened,
  hasPending,
  hasClaimable,
}: {
  assetSymbol: string;
  shareSymbol: string;
  estimatedReadySeconds?: number;
  screened: boolean;
  hasPending: boolean;
  hasClaimable: boolean;
}): WithdrawalPicture => {
  const standard = requestVaultWithdrawal({
    assetSymbol,
    shareSymbol,
    estimatedReadySeconds,
    hasPending,
    hasClaimable,
  });
  return {
    ...standard,
    steps: standard.steps.map((step) =>
      step.key === 'request'
        ? {
            ...step,
            detail: screened
              ? `Your ${shareSymbol} shares go to the screening contract, and DiversiFi checks the request before it joins the vault’s queue. A screening fee is taken in shares, even if it is turned down.`
              : `Your ${shareSymbol} shares wait with the vault, in its queue.`,
            cancellable: true,
          }
        : step.key === 'settlement'
          ? {
              ...step,
              actor: 'DiversiFi',
              detail:
                'DiversiFi settles the queue in the order requests were made, everyone in one batch at the same share price. If the fees due then are above your maximum, the request is handed back whole.',
              cancellable: !screened,
            }
          : step
    ),
    worstWait:
      'No limit on chain: DiversiFi decides when it settles, and nothing on chain makes it settle by any time.',
    cancelling: screened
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
  /** The holder's unclaimed requests, or undefined while they are not read or no wallet is on. */
  withdrawals: QueuedWithdrawal[] | undefined;
}): WithdrawalPicture => {
  const waiting = (withdrawals ?? []).filter((withdrawal) => !withdrawal.isClaimable);
  const ready = (withdrawals ?? []).filter((withdrawal) => withdrawal.isClaimable);
  const here: WithdrawalStepKey[] = [];
  if (waiting.length > 0) here.push('settlement');
  if (ready.length > 0) here.push('claim');

  // The holder's own oldest waiting request decides the wait; without one, a request made now.
  const payableFrom =
    waiting.length > 0
      ? waiting.reduce(
          (earliest, withdrawal) =>
            withdrawal.earliestPayableAt < earliest ? withdrawal.earliestPayableAt : earliest,
          waiting[0].earliestPayableAt
        )
      : timing?.nextEpochStartsAt;
  const whose = waiting.length > 0 ? 'Your request is' : 'A request made now is';
  const typicalWait =
    payableFrom == null || chainTime == null
      ? 'The vault’s epoch dates could not be read right now. They are read again shortly.'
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
            ? 'Until the next epoch'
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

/** The wait in time units for the badge on a `erc4626`, `erc7540` or `queued-withdrawal` vault's card. */
export const withdrawalWaitBadge = ({
  kind,
  assetSymbol,
  estimatedReadySeconds,
  timing,
}: {
  kind: Exclude<VaultKind, 'usd-prime'>;
  assetSymbol: string;
  estimatedReadySeconds?: number;
  timing?: QueueTiming;
}): string => {
  if (kind === 'erc4626') return 'Withdraw at once';
  if (kind === 'erc7540') {
    return estimatedReadySeconds == null
      ? 'Withdrawal wait not published'
      : `Withdrawal ready in ${describeWait(estimatedReadySeconds)} (our estimate)`;
  }
  if (timing == null) return 'Queued withdrawal';
  const typical =
    timing.nextEpochStartsAt > timing.chainTime
      ? Number(timing.nextEpochStartsAt - timing.chainTime)
      : 0;
  const worst = describeWait(typical + Number(timing.unlockSeconds));
  return typical <= 0
    ? `Withdrawal payable when funded, ${worst} or longer if ${assetSymbol} must unlock`
    : `Withdrawal in ${describeWait(typical)}, ${worst} or longer if ${assetSymbol} must unlock`;
};
