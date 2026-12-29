import { SITE_FILES, type SiteFile } from './site-files.js';

type WorkerEnv = { BYPASS_GEOLOCATION_CHECK?: string };

type VisitorRequest = Request & {
  /** Where Cloudflare places the visitor: an ISO 3166-1 country, and its ISO 3166-2 region without the country. */
  cf?: { country?: string; regionCode?: string };
};

/**
 * Where nobody may transact from: the Prohibited Jurisdictions of the General Terms (`GeneralTermsPage.tsx`) that
 * Cloudflare can tell apart, a country or `country-region`. It has no code for Northern Cyprus or South Ossetia, and
 * places Somaliland in Somalia. The territories of the United States have country codes of their own.
 */
const UNAUTHORIZED_JURISDICTIONS = new Map([
  ['AF', 'Afghanistan'],
  ['AO', 'Angola'],
  ['BY', 'Belarus'],
  ['BI', 'Burundi'],
  ['CF', 'Central African Republic'],
  ['CD', 'Democratic Republic of the Congo'],
  ['CG', 'Republic of the Congo'],
  ['CU', 'Cuba'],
  ['ET', 'Ethiopia'],
  ['GW', 'Guinea-Bissau'],
  ['IR', 'Iran'],
  ['IQ', 'Iraq'],
  ['CI', 'Ivory Coast'],
  ['LB', 'Lebanon'],
  ['LR', 'Liberia'],
  ['LY', 'Libya'],
  ['ML', 'Mali'],
  ['MM', 'Myanmar'],
  ['NI', 'Nicaragua'],
  ['KP', 'North Korea'],
  ['RU', 'Russia'],
  ['SO', 'Somalia'],
  ['SS', 'South Sudan'],
  ['SD', 'Sudan'],
  ['SY', 'Syria'],
  ['VE', 'Venezuela'],
  ['YE', 'Yemen'],
  ['ZW', 'Zimbabwe'],
  ['US', 'United States'],
  ['PR', 'Puerto Rico'],
  ['GU', 'Guam'],
  ['VI', 'United States Virgin Islands'],
  ['AS', 'American Samoa'],
  ['MP', 'Northern Mariana Islands'],
  ['UM', 'United States Minor Outlying Islands'],
  ['UA-43', 'Crimea'],
  ['UA-40', 'Crimea (Sevastopol)'],
  ['UA-14', 'Donetsk'],
  ['UA-09', 'Luhansk'],
  ['GE-AB', 'Abkhazia'],
]);

const mayTransactFrom = ({ cf }: VisitorRequest) =>
  !UNAUTHORIZED_JURISDICTIONS.has(cf?.country ?? '') &&
  !UNAUTHORIZED_JURISDICTIONS.has(`${cf?.country}-${cf?.regionCode}`);

/** The app's page. It answers every address the build has no file for, which the app's own router then reads. */
const APP_PAGE = '/index.html';

/** Whether the browser's copy, named by its `If-None-Match`, is the file as it is now. */
const browserCopyIsCurrent = (ifNoneMatch: string | null, file: SiteFile) =>
  (ifNoneMatch ?? '')
    .split(',')
    // Cloudflare marks an ETag weak (W/) when it compresses the answer, and the browser sends back what it got.
    .map((tag) => tag.trim().replace(/^W\//, ''))
    .some((tag) => tag === '*' || tag === file.etag);

const fileAnswer = (request: Request, file: SiteFile) => {
  const headers = { 'Content-Type': file.type, 'Cache-Control': file.cache, ETag: file.etag };
  return browserCopyIsCurrent(request.headers.get('If-None-Match'), file)
    ? new Response(null, { status: 304, headers })
    : new Response(request.method === 'HEAD' ? null : file.body, { headers });
};

const pageAnswer = (request: Request, transacting: 'allowed' | 'blocked') => {
  const page = SITE_FILES.get(APP_PAGE);
  if (!page) throw new Error(`The Worker was built without ${APP_PAGE}.`);
  // The page is this visitor's own, so nothing may keep it: they may open it next from somewhere else. It has no ETag and
  // is always sent whole, whatever copy the browser asks about.
  const headers = { 'Content-Type': page.type, 'Cache-Control': 'no-store' };
  if (request.method === 'HEAD') return new Response(null, { headers });
  return new HTMLRewriter()
    .on('html', {
      element(html) {
        html.setAttribute('data-transacting', transacting);
      },
    })
    .transform(new Response(page.body, { headers }));
};

const answerTo = (request: Request, transacting: 'allowed' | 'blocked') => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const { pathname, search } = new URL(request.url);
  // At an address such as //terms the app's router opens the start page. A single slash also keeps the redirect on this
  // site, since a Location of //name leads to a site of that name.
  const address = pathname.replace(/\/{2,}/g, '/').replace(/^\/index(\.html|\/)?$/, '/');
  if (address !== pathname) {
    return new Response(null, { status: 307, headers: { Location: address + search } });
  }
  const file = SITE_FILES.get(pathname);
  return file ? fileAnswer(request, file) : pageAnswer(request, transacting);
};

/** Which terms the site serves (`scripts/termsVersion.ts`), read by its own open tabs and by dashboards.diversifi.tech. */
const TERMS_VERSION_PATH = '/terms-version.json';

export default {
  /**
   * Serves the built app to everyone and says whether the visitor may transact, `allowed` or `blocked`: in the
   * `X-DFI-Transacting` header of every answer, and on the `html` element of every page as `data-transacting`. The app
   * (`src/lib/transacting/jurisdiction.ts`) shows the banner and refuses to send by that answer alone.
   */
  fetch(request: VisitorRequest, env: WorkerEnv): Response {
    const transacting =
      env.BYPASS_GEOLOCATION_CHECK === 'true' || mayTransactFrom(request) ? 'allowed' : 'blocked';
    const answer = answerTo(request, transacting);
    answer.headers.set('X-DFI-Transacting', transacting);
    if (new URL(request.url).pathname === TERMS_VERSION_PATH) {
      // It only names a public document, so any site may read it. It can change, so nothing may keep it.
      answer.headers.set('Access-Control-Allow-Origin', '*');
      answer.headers.set('Cache-Control', 'no-store');
    }
    return answer;
  },
};
