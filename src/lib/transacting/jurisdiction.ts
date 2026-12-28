import { hardhat } from 'viem/chains';

import { chainId } from '@/constants/chain';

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

const ANSWER_WITHIN_MS = 10_000;

/** Any path would do, since the Worker puts its answer on every one. This one is never kept by a cache. */
const ASKED_PATH = '/terms-version.json';

/** The Worker's answer for where the visitor is now, or null when none came. */
const askTheSite = async () => {
  // Not `AbortSignal.timeout`, which iPhones have only from iOS 16.
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), ANSWER_WITHIN_MS);
  try {
    const answer = await fetch(ASKED_PATH, {
      method: 'HEAD',
      cache: 'no-store',
      signal: abort.signal,
    });
    return answer.headers.get('X-DFI-Transacting');
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

/** Asks the site again, for a page left open while its visitor travelled. The whole app takes the new answer. */
export const askJurisdictionAgain = async (): Promise<JurisdictionStanding> => {
  if (HAS_NO_CHECK) return 'allowed';
  page.dataset.transacting = standingIn(await askTheSite());
  listeners.forEach((listener) => listener());
  return jurisdictionStanding();
};
