type WorkerEnv = {
  ASSETS: Fetcher;
  BYPASS_GEOLOCATION_CHECK?: string;
};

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

/** A browser opening a page asks for HTML, and for a script, a font or a picture it does not. */
const asksForAPage = (request: Request) => request.headers.get('Accept')?.includes('text/html');

export default {
  /**
   * Serves the built app to everyone and says whether the visitor may transact, `allowed` or `blocked`: in the
   * `X-DFI-Transacting` header of every answer, and on the `html` element of every page as `data-transacting`. The app
   * (`src/lib/transacting/jurisdiction.ts`) shows the banner and refuses to send by that answer alone.
   */
  async fetch(request: VisitorRequest, env: WorkerEnv): Promise<Response> {
    const transacting =
      env.BYPASS_GEOLOCATION_CHECK === 'true' || mayTransactFrom(request) ? 'allowed' : 'blocked';

    const fileRequest = new Request(request);
    if (asksForAPage(request)) {
      // "Not modified" would open the copy the browser kept, which carries no answer or that of an earlier place.
      fileRequest.headers.delete('If-None-Match');
      fileRequest.headers.delete('If-Modified-Since');
    }
    const file = await env.ASSETS.fetch(fileRequest);
    const answer = new Response(file.body, file);
    answer.headers.set('X-DFI-Transacting', transacting);
    if (!answer.headers.get('Content-Type')?.includes('text/html')) return answer;

    // The page is this visitor's own, so nothing may keep it: they may open it next from somewhere else.
    answer.headers.set('Cache-Control', 'no-store');
    answer.headers.delete('ETag');
    return new HTMLRewriter()
      .on('html', {
        element(html) {
          html.setAttribute('data-transacting', transacting);
        },
      })
      .transform(answer);
  },
};
