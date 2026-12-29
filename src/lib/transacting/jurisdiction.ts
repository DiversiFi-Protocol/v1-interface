import { hardhat } from 'viem/chains';

import { chainId } from '@/constants/chain';

import type { SiteAnswer } from './siteAnswer';

/**
 * Whether the visitor may transact from where they are, as the site's Worker says (`worker/index.ts`): on the page's
 * `html` element when it opened, and in a header of every later answer. The element holds the newest answer, so the
 * styles that make room for the banner and the app read the same one.
 *
 * Plain version: the site tells the page whether the visitor is somewhere they may not transact from, and the page
 * asks again before each transaction.
 */
export type JurisdictionStanding =
  | 'allowed'
  | 'blocked'
  /** The page or the answer does not say, as when the site was not served through its Worker. */
  | 'unchecked';

const page = document.documentElement;

/** A local chain's app is served with no Worker, and holds nothing of value. */
const HAS_NO_CHECK = chainId === hardhat.id && page.dataset.transacting == null;

const standingIn = (answer: string | null | undefined): JurisdictionStanding =>
  answer === 'allowed' || answer === 'blocked' ? answer : 'unchecked';

export const jurisdictionStanding = (): JurisdictionStanding =>
  HAS_NO_CHECK ? 'allowed' : standingIn(page.dataset.transacting);

const listeners = new Set<() => void>();
export const subscribeToJurisdiction = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Takes the site's newest answer, for a page left open while its visitor travelled. The whole app follows it. */
export const askJurisdictionAgain = async (
  askSite: () => Promise<SiteAnswer>
): Promise<JurisdictionStanding> => {
  if (HAS_NO_CHECK) return 'allowed';
  page.dataset.transacting = standingIn((await askSite()).transacting);
  listeners.forEach((listener) => listener());
  return jurisdictionStanding();
};
