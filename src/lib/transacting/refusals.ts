import { type Address, BaseError } from 'viem';

import { type TermsStanding, termsStandingOf } from '@/lib/terms/termsStanding';

import { isHighRiskAccount } from './highRiskAccounts';
import {
  askJurisdictionAgain,
  type JurisdictionStanding,
  jurisdictionStanding,
} from './jurisdiction';
import { askTheSite, type SiteAnswer } from './siteAnswer';

/** A refusal for where the visitor is, whatever account they connect. */
export type PlaceRefusal = { reason: 'unauthorized-jurisdiction' | 'unchecked-location' };

/** Why an account may not transact in the app. */
export type TransactingRefusal =
  | { reason: 'high-risk-wallet' }
  | PlaceRefusal
  | { reason: 'terms-not-signed'; standing: Exclude<TermsStanding, 'accepted'> };

/** The place part of a refusal, which is said on the buttons themselves. */
export const placeRefusalIn = (
  refusal: TransactingRefusal | undefined
): PlaceRefusal | undefined =>
  refusal?.reason === 'unauthorized-jurisdiction' || refusal?.reason === 'unchecked-location'
    ? { reason: refusal.reason }
    : undefined;

type TransactingRule = {
  /**
   * The refusal as the page knows it, asking nobody, so a button can show it before it is pressed, and before an
   * account is connected.
   */
  atRest?: (account: Address | undefined) => TransactingRefusal | undefined;
  /** The refusal asked for again before every send; `atRest` when it is left out. */
  beforeSend?: (
    account: Address,
    askSite: () => Promise<SiteAnswer>
  ) => Promise<TransactingRefusal | undefined>;
};

const refusalForStanding = (standing: JurisdictionStanding): PlaceRefusal | undefined => {
  if (standing === 'allowed') return undefined;
  return { reason: standing === 'blocked' ? 'unauthorized-jurisdiction' : 'unchecked-location' };
};

/**
 * The rules an account must pass to transact, in order: the first that refuses gives the reason, and no later one is
 * asked, so a visitor who may not transact is never asked to sign the terms.
 */
const TRANSACTING_RULES: readonly TransactingRule[] = [
  {
    atRest: (account) =>
      account != null && isHighRiskAccount(account) ? { reason: 'high-risk-wallet' } : undefined,
  },
  {
    atRest: () => refusalForStanding(jurisdictionStanding()),
    beforeSend: async (_account, askSite) =>
      refusalForStanding(await askJurisdictionAgain(askSite)),
  },
  {
    beforeSend: async (account, askSite) => {
      const standing = await termsStandingOf(account, askSite);
      return standing === 'accepted' ? undefined : { reason: 'terms-not-signed', standing };
    },
  },
];

export const refusalAtRest = (account: Address | undefined) => {
  for (const { atRest } of TRANSACTING_RULES) {
    const refusal = atRest?.(account);
    if (refusal != null) return refusal;
  }
  return undefined;
};

export const refusalBeforeSend = async (account: Address) => {
  let answer: Promise<SiteAnswer> | undefined;
  const askSiteOnce = () => (answer ??= askTheSite());
  for (const { atRest, beforeSend } of TRANSACTING_RULES) {
    const refusal = await (beforeSend != null
      ? beforeSend(account, askSiteOnce)
      : atRest?.(account));
    if (refusal != null) return refusal;
  }
  return undefined;
};

const REFUSAL_SENTENCE: Record<TransactingRefusal['reason'], string> = {
  'high-risk-wallet': 'Your address is restricted, so this wasn’t sent.',
  'unauthorized-jurisdiction':
    'Transactions are unavailable in your jurisdiction, so this wasn’t sent.',
  'unchecked-location': 'We could not check your location, so this wasn’t sent.',
  'terms-not-signed':
    'This account’s acceptance of the terms isn’t confirmed, so this wasn’t sent.',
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
