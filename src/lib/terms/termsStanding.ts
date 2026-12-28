import { CURRENT_TERMS } from '@/terms/currentVersion';
import type { Address } from 'viem';
import { hardhat } from 'viem/chains';

import { chainId } from '@/constants/chain';
import { envVar } from '@/constants/environment';

import { siteServesThisVersion } from './siteVersion';
import { readAcceptance } from './termsService';

/**
 * Where an account stands with the current terms: it accepted them, it has not, the site has published a newer version
 * than this tab holds, or nobody could say.
 */
export type TermsStanding = 'accepted' | 'not-accepted' | 'newer-version' | 'unconfirmed';

/** A private test chain has no terms to accept, unless its build names a service, as the browser tests' does. */
const NO_TERMS_HERE = chainId === hardhat.id && envVar.termsServiceUrl == null;

const rememberedKey = (account: Address) =>
  `dfi-terms-accepted:${CURRENT_TERMS.sha256}:${account.toLowerCase()}`;

const isRemembered = (account: Address) => {
  try {
    return localStorage.getItem(rememberedKey(account)) != null;
  } catch {
    // A browser that keeps nothing for the site: the service is asked each time.
    return false;
  }
};

/** Remembers in this browser that the service holds the account's acceptance, so it is not asked for again. */
export const rememberAcceptance = (account: Address) => {
  try {
    localStorage.setItem(rememberedKey(account), 'true');
  } catch {
    // As in `isRemembered`.
  }
};

export const termsStandingOf = async (account: Address): Promise<TermsStanding> => {
  if (NO_TERMS_HERE) return 'accepted';
  try {
    if (!(await siteServesThisVersion())) return 'newer-version';
    if (isRemembered(account)) return 'accepted';
    if (!(await readAcceptance(account))) return 'not-accepted';
    rememberAcceptance(account);
    return 'accepted';
  } catch (error) {
    console.error(error);
    return 'unconfirmed';
  }
};
