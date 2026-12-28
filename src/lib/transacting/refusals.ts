import { type Address, BaseError } from 'viem';

import { isHighRiskAccount } from './highRiskAccounts';

/** Why an account may not transact in the app. */
export type TransactingRefusal = { reason: 'high-risk-wallet' };

type TransactingRule = {
  /** The refusal as the page knows it, asking nobody, so a button can show it before it is pressed. */
  atRest?: (account: Address) => TransactingRefusal | undefined;
  /** The refusal asked for again before every send; `atRest` when it is left out. */
  beforeSend?: (account: Address) => Promise<TransactingRefusal | undefined>;
};

/**
 * The rules an account must pass to transact, in order: the first that refuses gives the reason, and no later one is
 * asked.
 */
const TRANSACTING_RULES: readonly TransactingRule[] = [
  {
    atRest: (account) => (isHighRiskAccount(account) ? { reason: 'high-risk-wallet' } : undefined),
  },
];

export const refusalAtRest = (account: Address) => {
  for (const { atRest } of TRANSACTING_RULES) {
    const refusal = atRest?.(account);
    if (refusal != null) return refusal;
  }
  return undefined;
};

export const refusalBeforeSend = async (account: Address) => {
  for (const { atRest, beforeSend } of TRANSACTING_RULES) {
    const refusal = await (beforeSend ?? atRest)?.(account);
    if (refusal != null) return refusal;
  }
  return undefined;
};

const REFUSAL_SENTENCE: Record<TransactingRefusal['reason'], string> = {
  'high-risk-wallet': 'Your address is restricted, so this wasn’t sent.',
};

/** A request the app refused to pass on to the wallet. The wallet never saw it, so nothing was sent. */
export class TransactingRefusedError extends BaseError {
  constructor({ reason }: TransactingRefusal) {
    super(REFUSAL_SENTENCE[reason], { name: 'TransactingRefusedError' });
  }
}

/** The refusal inside an error a wallet call threw, or undefined when the app did not refuse it. */
export const transactingRefusalIn = (error: unknown) => {
  if (!(error instanceof BaseError)) return undefined;
  const refused = error.walk((cause) => cause instanceof TransactingRefusedError);
  return refused instanceof TransactingRefusedError ? refused : undefined;
};
