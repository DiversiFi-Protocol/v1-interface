import { type APIRequestContext, expect, test } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { WORKER_BUILD_DIR } from './servers';
import { visitorFrom, type VisitorPlace } from './visitor';
import { startWorker } from './workerServer';

/**
 * What the Worker that serves app.diversifi.tech (`worker/index.ts`), as a deploy uploads it
 * (playwright.worker.config.ts), tells the app about where a visitor is.
 *
 * Intent (docs/decisions/2026-12-27-unauthorized-jurisdictions-view-under-a-banner.md): every visitor gets the app; a
 * visitor from a place the terms prohibit gets it marked `blocked`, everyone else marked `allowed`, and no page with a
 * mark is ever kept and shown again from somewhere else.
 *
 * Plain version: the test visits the site as people from each place in the terms and from other places, and checks that
 * the site opens for all of them and says correctly who may not send a transaction.
 */

/**
 * Every place the Worker must mark, beside the name the terms prohibit it under. Written out here so that a place
 * dropped from the Worker's list fails.
 */
const UNAUTHORIZED_PLACES: [inTheTerms: string, place: VisitorPlace][] = [
  ['Abkhazia', { country: 'GE', regionCode: 'AB' }],
  ['Afghanistan', { country: 'AF' }],
  ['Angola', { country: 'AO' }],
  ['Belarus', { country: 'BY' }],
  ['Burundi', { country: 'BI' }],
  ['Central African Republic', { country: 'CF' }],
  ['Congo', { country: 'CD' }],
  ['Congo', { country: 'CG' }],
  ['Cuba', { country: 'CU' }],
  ['Crimea', { country: 'UA', regionCode: '43' }],
  ['Crimea', { country: 'UA', regionCode: '40' }],
  ['Ethiopia', { country: 'ET' }],
  ['Guinea-Bissau', { country: 'GW' }],
  ['Iran', { country: 'IR' }],
  ['Iraq', { country: 'IQ' }],
  ['Ivory Coast (Cote DʼIvoire)', { country: 'CI' }],
  ['Lebanon', { country: 'LB' }],
  ['Liberia', { country: 'LR' }],
  ['Libya', { country: 'LY' }],
  ['Mali', { country: 'ML' }],
  ['Burma (Myanmar)', { country: 'MM' }],
  ['Nicaragua', { country: 'NI' }],
  ['North Korea', { country: 'KP' }],
  ['Russia', { country: 'RU' }],
  ['Somalia', { country: 'SO' }],
  ['South Sudan', { country: 'SS' }],
  ['Sudan', { country: 'SD' }],
  ['Syria', { country: 'SY' }],
  ['Ukraine (Donetsk and Luhansk regions)', { country: 'UA', regionCode: '14' }],
  ['Ukraine (Donetsk and Luhansk regions)', { country: 'UA', regionCode: '09' }],
  ['United States', { country: 'US', regionCode: 'CA' }],
  ['United States', { country: 'PR' }],
  ['United States', { country: 'GU' }],
  ['United States', { country: 'VI' }],
  ['United States', { country: 'AS' }],
  ['United States', { country: 'MP' }],
  ['United States', { country: 'UM' }],
  ['Venezuela', { country: 'VE' }],
  ['Yemen', { country: 'YE' }],
  ['Zimbabwe', { country: 'ZW' }],
];

/** Prohibited in the terms, and not to be told apart: Cloudflare has no code for these places. */
const PLACES_WITHOUT_A_CODE = ['Northern Cyprus', 'Somaliland', 'South Ossetia'];

const ALLOWED_PLACES: Record<string, VisitorPlace> = {
  Canada: { country: 'CA', regionCode: 'ON' },
  Germany: { country: 'DE', regionCode: 'BE' },
  Singapore: { country: 'SG' },
  Kyiv: { country: 'UA', regionCode: '30' },
  'Ukraine, region unknown': { country: 'UA' },
  Tbilisi: { country: 'GE', regionCode: 'TB' },
  'a region of Germany numbered as Crimea is': { country: 'DE', regionCode: '43' },
  Tor: { country: 'T1' },
  'nowhere Cloudflare knows': {},
};

const PAGES = [
  '/',
  '/dfiusd',
  '/account',
  '/vaults/0xDF1114D093e5998EA4141ff755f8eF237aC4A48c',
  '/terms/GeneralTerms',
  '/blocked',
  '/no-such-page?from=somewhere',
  '/assets/no-such-file.js',
];

const OPENS_A_PAGE = { Accept: 'text/html,application/xhtml+xml' };

const markOf = (html: string) => /<html\b[^>]*\sdata-transacting="([^"]*)"/.exec(html)?.[1];

/** Opens `address` as a visitor from `place` and expects the app, marked with `answer` and never to be kept. */
const expectPageMarked = async (
  request: APIRequestContext,
  { url, place, answer }: { url: string; place: VisitorPlace; answer: 'allowed' | 'blocked' }
) => {
  const from = `${url} from ${JSON.stringify(place)}`;
  const response = await request.get(url, {
    headers: { ...OPENS_A_PAGE, ...visitorFrom(place) },
    maxRedirects: 0,
  });
  const html = await response.text();
  expect.soft(response.status(), `the status of ${from}`).toBe(200);
  expect.soft(html, `the app at ${from}`).toContain('<div id="root">');
  expect.soft(markOf(html), `the mark on ${from}`).toBe(answer);
  const headers = response.headers();
  expect.soft(headers['x-dfi-transacting'], `the header of ${from}`).toBe(answer);
  expect.soft(headers['cache-control'], `the caching of ${from}`).toBe('no-store');
  expect.soft(headers.etag, `the version tag of ${from}`).toBeUndefined();
};

test('a visitor from every place the terms prohibit gets the app, marked blocked, at every address', async ({
  baseURL,
  request,
}) => {
  await Promise.all(
    UNAUTHORIZED_PLACES.flatMap(([, place]) =>
      PAGES.map((address) =>
        expectPageMarked(request, { url: baseURL + address, place, answer: 'blocked' })
      )
    )
  );
});

test('everyone else gets the app marked allowed, the rest of Ukraine and Georgia included', async ({
  baseURL,
  request,
}) => {
  await Promise.all(
    Object.values(ALLOWED_PLACES).flatMap((place) =>
      PAGES.map((address) =>
        expectPageMarked(request, { url: baseURL + address, place, answer: 'allowed' })
      )
    )
  );
});

for (const document of ['GeneralTerms', 'DFiUSDMintUserTerms']) {
  test(`the places marked blocked are the prohibited jurisdictions of /terms/${document}`, async ({
    page,
  }) => {
    await page.goto(`/terms/${document}`);
    const sentence = await page
      .getByText('the following jurisdictions (the “Prohibited Jurisdictions”):')
      .innerText();
    const named = sentence
      .replace(/^[^]*“Prohibited Jurisdictions”\): /, '')
      .replace(/[.;]$/, '')
      // The Mint User Agreement writes "Guinea- Bissau".
      .replace('- ', '-')
      .split(', ');
    const marked = new Set(UNAUTHORIZED_PLACES.map(([inTheTerms]) => inTheTerms));
    expect(named.sort()).toEqual([...marked, ...PLACES_WITHOUT_A_CODE].sort());
  });
}

test('a page a browser kept is never reopened as it was, whatever version tag it asks with', async ({
  baseURL,
  request,
}) => {
  const reopened = await request.get(`${baseURL}/`, {
    // The asterisk names any copy at all, so also one kept from before the site marked its pages.
    headers: { ...OPENS_A_PAGE, ...visitorFrom({ country: 'US' }), 'If-None-Match': '*' },
  });
  expect(reopened.status()).toBe(200);
  expect(markOf(await reopened.text())).toBe('blocked');
});

/** Every file of the build but the page, as the address it is served at. */
const builtFiles = () =>
  readdirSync(WORKER_BUILD_DIR, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(WORKER_BUILD_DIR.length))
    .filter((file) => file !== '/index.html');

for (const country of ['DE', 'US']) {
  test(`a visitor from ${country} gets each built file byte for byte`, async ({
    baseURL,
    request,
  }) => {
    for (const file of builtFiles()) {
      const response = await request.get(baseURL + file, { headers: visitorFrom({ country }) });
      expect.soft(response.status(), `the status at ${file}`).toBe(200);
      const matches = (await response.body()).equals(readFileSync(join(WORKER_BUILD_DIR, file)));
      expect.soft(matches, `${file} is the file as built`).toBe(true);
    }
  });
}

/*
 * Intent (docs/decisions/2026-12-26-accounts-sign-the-terms-before-they-transact.md): dashboards.diversifi.tech reads
 * here which terms are current, and a kept answer would hide a new version. The page is on another origin, `localhost`,
 * and its requests come from the United States, where nobody may transact.
 */
test('another site can read which terms this one serves, from an unauthorized place too, and nobody keeps the answer', async ({
  baseURL,
  page,
}) => {
  const address = `${baseURL}/terms-version.json`;
  await page.goto(baseURL!.replace('127.0.0.1', 'localhost'));
  const served = page.waitForResponse(address);
  const read = await page.evaluate(async (url) => (await fetch(url)).text(), address);
  expect(read).toBe(readFileSync(join(WORKER_BUILD_DIR, 'terms-version.json'), 'utf8'));
  expect((await served).headers()['cache-control']).toBe('no-store');
});

test('a font the browser holds is not sent again', async ({ baseURL, request }) => {
  const font = `${baseURL}/fonts/host-grotesk-latin-wght-normal.woff2`;
  const { etag } = (await request.get(font)).headers();
  const again = await request.get(font, { headers: { Accept: '*/*', 'If-None-Match': etag } });
  expect(again.status()).toBe(304);
});

test('testnet.diversifi.tech marks everyone allowed', async ({ request }) => {
  const { site, stop } = await startWorker({
    site: 'testnet',
    buildDir: WORKER_BUILD_DIR,
    port: Number(process.env.E2E_WORKER_PORT ?? 5201) + 1,
  });
  try {
    for (const country of ['US', 'IR', 'DE'])
      await expectPageMarked(request, { url: `${site}/`, place: { country }, answer: 'allowed' });
  } finally {
    await stop();
  }
});
