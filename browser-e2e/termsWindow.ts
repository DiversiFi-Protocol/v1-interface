import type { Page } from '@playwright/test';
import { type Address, getAddress } from 'viem';

/*
 * What the terms specs share: the window an account meets before it can transact, the message it signs, and a new
 * version of the terms going live.
 */

/** A version of the terms, as the site says which one it serves. */
export type PublishedTerms = { version: string; fingerprint: string };

const SITE_VERSION = '/terms-version.json';

export const publishedTerms = async (page: Page) =>
  (await (await page.request.get(SITE_VERSION)).json()) as PublishedTerms;

/**
 * The words an account signs, typed here as the terms service takes them (dfi-indexer, docs/reference/terms.md): a
 * change to the app's own copy alone must fail.
 */
export const termsMessageFor = (account: Address, { version, fingerprint }: PublishedTerms) =>
  `DiversiFi terms, version ${version}

I have read and accept the DiversiFi General Terms and, for each DiversiFi product I use, that product's terms.
I meet the eligibility rules in those terms.

Account: ${getAddress(account)}
Terms: https://app.diversifi.tech/terms
Fingerprint: ${fingerprint}

Signing is free and sends no transaction.`;

export const termsWindow = (page: Page) => {
  const window = page.getByRole('dialog');
  return {
    window,
    message: window.getByTestId('terms-message'),
    problem: window.getByRole('alert'),
    signMessage: window.getByRole('button', { name: 'Sign message' }),
    notNow: window.getByRole('button', { name: 'Not now' }),
    reload: window.getByRole('button', { name: 'Reload' }),
    tryAgain: window.getByRole('button', { name: 'Try again' }),
  };
};

/**
 * Has the site serve `next` as its terms from here on: what it says it serves, at once, and the version a page is
 * loaded with, from the page's next load.
 */
export const publishTerms = async (page: Page, next: PublishedTerms) => {
  const current = await publishedTerms(page);
  await page.route(`**${SITE_VERSION}`, (route) => route.fulfill({ json: next }));
  await page.route('**/src/terms/versions/*.json*', async (route) => {
    const response = await route.fetch();
    const body = (await response.text())
      .replaceAll(current.version, next.version)
      .replaceAll(current.fingerprint, next.fingerprint);
    await route.fulfill({ response, body });
  });
};

/**
 * Answers in the terms service's place that `account` accepted the site's terms, for a spec about something else in a
 * published build, whose service is another computer.
 */
export const answerAsAccepted = async (page: Page, account: Address) => {
  const { fingerprint } = await publishedTerms(page);
  await page.route(
    `https://terms-api.diversifi.tech/v1/acceptances/${fingerprint}/${getAddress(account)}`,
    (route) =>
      route.fulfill({ json: { accepted: true }, headers: { 'Access-Control-Allow-Origin': '*' } })
  );
};
