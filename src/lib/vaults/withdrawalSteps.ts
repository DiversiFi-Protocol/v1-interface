import { describeWait } from './amounts';

/**
 * The step picture of a slow withdrawal: the four steps money takes back to the wallet when it cannot leave at once,
 * who acts at each one, where the holder is, how long the wait typically is and at worst, whether the amount still
 * earns while it waits, and whether the request can be cancelled. Ported from v2-interface's `lib/withdrawalSteps.ts`
 * (the request-then-claim and USD Prime pictures only). Every sentence says what the contracts do, and a time nobody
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
