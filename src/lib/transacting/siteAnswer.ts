import { CURRENT_TERMS } from '@/terms/currentVersion';

import { timeLimit } from '@/lib/timeLimit';

/** Written into every build, and served by the dev server, by `termsVersion` in `scripts/termsVersion.ts`. */
const TERMS_VERSION_PATH = '/terms-version.json';
const ANSWER_WITHIN_MS = 10_000;

/** What the site says to one question. */
export type SiteAnswer = {
  /** Its Worker's word for where the visitor is (`worker/index.ts`), or null when none came. */
  transacting: string | null;
  /** Whether it still serves the version of the terms this tab was opened with, or undefined when it did not say. */
  servesThisVersion: boolean | undefined;
};

const fingerprintIn = (body: string) => {
  try {
    return (JSON.parse(body) as { fingerprint?: unknown } | null)?.fingerprint;
  } catch {
    // The site answers a file it does not have with its first page, so this is another build of it.
    return undefined;
  }
};

/**
 * Asks the site, for a tab left open while its visitor travelled or the terms changed. One request answers both,
 * because the Worker puts its word on every answer. The path is one that no cache keeps.
 */
export const askTheSite = async (): Promise<SiteAnswer> => {
  let transacting: string | null = null;
  try {
    const response = await fetch(TERMS_VERSION_PATH, {
      cache: 'no-store',
      signal: timeLimit(ANSWER_WITHIN_MS),
    });
    transacting = response.headers.get('X-DFI-Transacting');
    if (!response.ok) throw new Error(`The site answered ${response.status}.`);
    const servesThisVersion = fingerprintIn(await response.text()) === CURRENT_TERMS.sha256;
    return { transacting, servesThisVersion };
  } catch (error) {
    console.error(error);
    return { transacting, servesThisVersion: undefined };
  }
};
