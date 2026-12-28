import { CURRENT_TERMS } from '@/terms/currentVersion';

import { timeLimit } from './timeLimit';

/** Written into every build, and served by the dev server, by `termsVersion` in `scripts/termsVersion.ts`. */
const SITE_VERSION_PATH = '/terms-version.json';
const ANSWER_WITHIN_MS = 10_000;

/**
 * Whether the site still serves the version of the terms this tab was opened with. A tab can stay open across a new
 * version, and what it would show, sign and remember is the old one. Throws when the site does not answer.
 */
export const siteServesThisVersion = async () => {
  const response = await fetch(SITE_VERSION_PATH, {
    cache: 'no-store',
    signal: timeLimit(ANSWER_WITHIN_MS),
  });
  if (!response.ok) throw new Error(`The site answered ${response.status}.`);
  // The site answers a file it does not have with its first page, so anything unreadable is another build of it.
  const served = (await response.json().catch(() => undefined)) as
    | { fingerprint?: unknown }
    | undefined;
  return served?.fingerprint === CURRENT_TERMS.sha256;
};
