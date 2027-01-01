import { expect, type Locator, type Page, test } from '@playwright/test';

import { placeVisitor, visitorFrom, type VisitorPlace } from './visitor';

/**
 * The banner a visitor from an unauthorized jurisdiction reads above the app (`src/design/JurisdictionBanner.tsx`), on
 * the mainnet production build behind the site's own Worker (playwright.worker.config.ts).
 *
 * Intent: "instead of entirely blocking a jurisdiction for the diversifi site, just show a banner at the top that says
 * 'you are accessing this app from an unauthorized jurisdiction'": it is on top of every page, the terms included, it
 * stays in view and covers nothing, and nobody else sees it.
 *
 * Plain version: the test opens the site as someone from the United States or Iran and checks that the yellow strip is
 * at the top of every page and hides nothing, then as someone from Germany, who must not see it.
 */
const SENTENCE = 'you are accessing this app from an unauthorized jurisdiction';

const SHELL_PAGES = ['/', '/vaults/0xDF1114D093e5998EA4141ff755f8eF237aC4A48c', '/no-such-page'];
const TERMS_PAGES = ['/terms', '/terms/GeneralTerms', '/terms/PrivacyNotice'];

const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
  'narrow phone': { width: 320, height: 640 },
} as const;

/** Requests to any host other than this computer are refused, so the pages load only what the build ships. */
const THIS_COMPUTER = /^https?:\/\/(127\.0\.0\.1|localhost)[:/]/;

const visitFrom = async (page: Page, site: string, place: VisitorPlace) => {
  await page.route(
    (url) => !THIS_COMPUTER.test(url.href),
    (route) => route.abort()
  );
  await placeVisitor(page, site, place);
};

const boxOf = async (locator: Locator) => (await locator.boundingBox())!;

const banner = (page: Page) => page.getByTestId('jurisdiction-banner');

/** The strip across the top of the window, with its whole sentence inside it. */
const expectBannerOnTop = async (page: Page, viewport: { width: number }) => {
  const sentence = banner(page).getByText(SENTENCE, { exact: true });
  await expect(sentence).toBeInViewport({ ratio: 1 });
  const strip = await boxOf(banner(page));
  expect(strip).toMatchObject({ x: 0, y: 0, width: viewport.width });
  const words = await boxOf(sentence);
  expect(words.y).toBeGreaterThanOrEqual(0);
  expect(words.y + words.height).toBeLessThanOrEqual(strip.height);
  return strip.height;
};

/** The line the sentence ends on, since on a phone it takes two. */
const lastLineOfSentence = (page: Page) =>
  banner(page)
    .getByText(SENTENCE, { exact: true })
    .evaluate((sentence) => {
      const { right, top, bottom } = [...sentence.getClientRects()].at(-1)!;
      return { right, top, bottom };
    });

const scrollToTheEnd = (page: Page) =>
  page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

for (const [device, viewport] of Object.entries(VIEWPORTS)) {
  test.describe(`on a ${device}`, () => {
    test.use({ viewport });

    test('the banner is above every page, stays in view and covers nothing', async ({
      page,
      baseURL,
    }) => {
      await visitFrom(page, baseURL!, { country: 'US' });
      for (const address of SHELL_PAGES) {
        await page.goto(address);
        const bannerHeight = await expectBannerOnTop(page, viewport);
        const topBar = page.getByRole('banner');
        const topBarBox = await boxOf(topBar);
        expect(topBarBox.y).toBe(bannerHeight);
        // With no room made for the banner, the top bar still sits below it, and covers the page instead.
        expect((await boxOf(page.getByRole('main'))).y).toBeGreaterThanOrEqual(
          topBarBox.y + topBarBox.height
        );
        await scrollToTheEnd(page);
        await expectBannerOnTop(page, viewport);
        expect((await boxOf(topBar)).y).toBe(bannerHeight);
      }
      for (const address of TERMS_PAGES) {
        await page.goto(address);
        const bannerHeight = await expectBannerOnTop(page, viewport);
        expect((await boxOf(page.getByRole('main'))).y).toBe(bannerHeight);
        await scrollToTheEnd(page);
        await expectBannerOnTop(page, viewport);
      }
    });

    test('its info icon follows the last word and says what the visitor can and cannot do, inside the window', async ({
      page,
      baseURL,
    }) => {
      await visitFrom(page, baseURL!, { country: 'IR' });
      await page.goto('/');
      await expectBannerOnTop(page, viewport);
      const icon = page.getByRole('button', { name: 'about this banner' });
      // The approved drawing has the icon right after the last word, on its line, however many lines there are.
      const lastLine = await lastLineOfSentence(page);
      const { x, y, height } = await boxOf(icon);
      expect(x - lastLine.right).toBeGreaterThanOrEqual(0);
      expect(x - lastLine.right).toBeLessThanOrEqual(8);
      expect(y + height / 2).toBeGreaterThan(lastLine.top);
      expect(y + height / 2).toBeLessThan(lastLine.bottom);
      await icon.click();
      const explanation = page.getByTestId('jurisdiction-banner-info-text');
      await expect(explanation).toHaveText(
        'you can look around. nothing here is offered in your jurisdiction, and no transaction can be sent from it.'
      );
      await expect(explanation).toBeInViewport({ ratio: 1 });
    });

    test('a visitor from Germany sees no banner and no gap where it would be', async ({
      page,
      baseURL,
    }) => {
      await visitFrom(page, baseURL!, { country: 'DE' });
      await page.goto('/');
      const topBar = page.getByRole('banner');
      await expect(topBar).toBeVisible();
      expect((await boxOf(topBar)).y).toBe(0);
      await expect(banner(page)).toHaveCount(0);
      await page.goto('/terms/GeneralTerms');
      await expect(page.getByRole('heading').first()).toBeVisible();
      await expect(banner(page)).toHaveCount(0);
    });
  });
}

test('on a phone, the menu opens below the banner', async ({ page, baseURL }) => {
  await page.setViewportSize(VIEWPORTS.phone);
  await visitFrom(page, baseURL!, { country: 'US' });
  await page.goto('/');
  await page.getByRole('button', { name: 'menu', exact: true }).click();
  const closeButton = page.getByRole('button', { name: 'close menu' });
  await expect(closeButton).toBeInViewport({ ratio: 1 });
  const bannerHeight = await expectBannerOnTop(page, VIEWPORTS.phone);
  expect((await boxOf(page.getByTestId('app-menu'))).y).toBe(bannerHeight);
  await closeButton.click();
  await expect(page.getByRole('button', { name: 'menu', exact: true })).toBeFocused();
});

test('an old /blocked link opens the first page of the app under the banner', async ({
  page,
  baseURL,
}) => {
  await visitFrom(page, baseURL!, { country: 'US' });
  await page.goto('/blocked');
  await expect(page.getByRole('heading', { name: 'swap, mint and redeem DFiUSD' })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/');
  await expect(banner(page)).toBeVisible();
});

test('a visitor who travels sees the banner on the next page they open, and not once they are back', async ({
  page,
}) => {
  // The visitor's place goes with each request from the browser itself, so the browser's own cache stays on.
  for (const [country, bannersShown] of [
    ['DE', 0],
    ['US', 1],
    ['DE', 0],
  ] as const) {
    await page.setExtraHTTPHeaders(visitorFrom({ country }));
    await page.goto('/');
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(banner(page)).toHaveCount(bannersShown);
  }
});
