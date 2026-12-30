import { expect, type Locator, test } from '@playwright/test';

/** Each text of a terms page with the edges its words are drawn between, once the page's own font has loaded. */
const drawnTextsOf = async (terms: Locator) => {
  await terms.page().evaluate(() => document.fonts.ready.then(() => undefined));
  return terms.evaluate((element) => {
    const drawn: { text: string; leftEdge: number; rightEdge: number }[] = [];
    const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(texts.currentNode);
      // A lone space between two lines is not drawn: its box is empty and measures as if at the window's left edge.
      if (range.getClientRects().length === 0) continue;
      const { left, right } = range.getBoundingClientRect();
      drawn.push({ text: texts.currentNode.nodeValue!, leftEdge: left, rightEdge: right });
    }
    return drawn;
  });
};

/**
 * The terms the live site publishes, as the mainnet production bundle serves them (playwright.config.ts).
 *
 * Requirement (docs/decisions/2026-12-23-new-terms-published-without-savings-and-dfiusd.md): the General Terms, the
 * USD Prime terms with their schedule filled and a privacy notice are published and linked to each other, and
 * app.diversifi.tech/terms, the address the schedule names, lists them; no Diversified Savings terms are served.
 *
 * The signing decision (docs/decisions/2026-12-26-accounts-sign-the-terms-before-they-transact.md) makes the
 * depositor’s statement the check. Someone following the links must not find a stricter rule on another page.
 */
test('the footer links the General Terms, USD Prime schedule and privacy notice under one signed eligibility rule', async ({
  page,
}) => {
  const revision = 'Last updated: December 30, 2026';
  await page.goto('/');
  const footer = page.getByRole('navigation', { name: 'terms' });
  const opened = page.waitForEvent('popup');
  await footer.getByRole('link', { name: 'General Terms', exact: true }).click();
  const terms = await opened;

  await expect(
    terms.getByRole('heading', { name: 'General Terms and Conditions', exact: true })
  ).toBeVisible();
  await expect(terms.getByText('For USD Prime only')).toContainText(
    'an eligible investor written permission'
  );
  await expect(terms.getByText(revision)).toBeVisible();
  await expect(terms.getByText(/Not in effect|Draft:/)).toHaveCount(0);
  await expect(terms.getByText(/savings/i)).toHaveCount(0);
  for (const name of [
    'DFiUSD Terms and Conditions',
    'DFiUSD Mint User Agreement',
    'USD Prime Vault Terms and Conditions',
  ]) {
    await expect(terms.getByRole('link', { name })).toBeVisible();
  }

  await terms.getByRole('link', { name: 'USD Prime Vault Terms and Conditions' }).click();
  await expect(
    terms.getByRole('heading', { name: 'USD Prime Vault Terms and Conditions' })
  ).toBeVisible();
  await expect(terms.getByText(revision)).toBeVisible();
  const depositRule = terms.getByText('Before granting or continuing direct deposit access');
  await expect(depositRule).toContainText(
    'before approving each screened deposit, we require a message signed with the depositing wallet stating that you accept the current General Terms and these product terms, including the schedule, and meet their eligibility requirements.'
  );
  await expect(depositRule).toContainText(
    'We keep a dated record of the signed message, the wallet address and the exact versions accepted.'
  );
  await expect(depositRule).toContainText('We rely on your statement of eligibility.');
  await expect(depositRule).toContainText(
    'In an individual case, we may require proof of eligibility'
  );
  await expect(terms.getByText(/Not in effect|Draft:|Complete before use/)).toHaveCount(0);
  await expect(terms.getByText(/savings/i)).toHaveCount(0);

  // A blank left in the schedule is a bracketed instruction.
  const schedule = terms
    .locator('h3', { hasText: /^Schedule$/ })
    .locator('xpath=following-sibling::ul[1]');
  const entries = schedule.getByRole('listitem');
  await expect(entries).toHaveCount(8);
  expect(await schedule.innerText()).not.toMatch(/[[\]]/);
  await expect(schedule).toContainText('Folio No. 155771076');
  await expect(schedule).toContainText('0xDF1114D093e5998EA4141ff755f8eF237aC4A48c');
  await expect(schedule).toContainText(
    'Eligible users: any accredited investor from outside of the Prohibited Jurisdictions, excluding Prohibited Persons under the General Terms.'
  );
  await expect(schedule).toContainText('Genesis Block or its team holds DiversiFi tokens');

  await schedule.getByRole('link', { name: 'DiversiFi Privacy Notice' }).click();
  await expect(terms.getByRole('heading', { name: 'Privacy Notice', exact: true })).toBeVisible();
  await expect(terms.getByText(revision)).toBeVisible();
  const collection = terms.getByText(
    'For USD Prime, we rely on your statement of eligibility in the signed message'
  );
  await expect(collection).toContainText(
    'In individual cases, we or our service providers may collect additional information'
  );
});

test('the footer links the USD Prime terms and the privacy notice, and no savings terms are served', async ({
  page,
}) => {
  await page.goto('/');
  const footer = page.getByRole('navigation', { name: 'terms' });
  await expect(footer.getByRole('link', { name: 'USD Prime Terms' })).toHaveAttribute(
    'href',
    '/terms/USDPrimeTerms'
  );
  await expect(footer.getByRole('link', { name: 'Privacy Notice' })).toHaveAttribute(
    'href',
    '/terms/PrivacyNotice'
  );

  await page.goto('/terms/DiversifiedSavingsTerms');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});

/**
 * Requirement (docs/decisions/2026-12-27-unauthorized-jurisdictions-view-under-a-banner.md): the Mint User Agreement,
 * whose list of prohibited places gains Iraq, carries the date of that amendment, and the DFiUSD Terms, which that
 * amendment does not touch, keep theirs. Their second heading names the coin in full, the one exception to their
 * staying as they were live (docs/decisions/2026-12-23-new-terms-published-without-savings-and-dfiusd.md).
 */
test('the DFiUSD Terms keep the date they were live with, and the Mint User Agreement has the date of its amendment', async ({
  page,
}) => {
  for (const [address, heading, date] of [
    ['/terms/DFiUSDTerms', 'DFIUSD Terms and Conditions', 'September 2025'],
    ['/terms/DFiUSDMintUserTerms', 'DFIUSD Mint User Agreement', 'December 2026'],
  ]) {
    await page.goto(address);
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await expect(page.getByText(/^Last updated: /)).toHaveText(`Last updated: ${date}`);
  }
  await page.goto('/terms/DFiUSDTerms');
  await expect(page.getByRole('heading', { name: '2. About DFIUSD', exact: true })).toBeVisible();
});

/**
 * Requirement (docs/decisions/2026-12-27-unauthorized-jurisdictions-view-under-a-banner.md): the terms say that someone
 * in a prohibited jurisdiction may view the App and may not transact, so a visitor who only reads agrees to nothing
 * untrue, and the privacy notice says what the place of a visitor is used for. The words are the ones the project owner
 * approved.
 */
test('the terms let a visitor from a prohibited jurisdiction view the App, in the approved words', async ({
  page,
}) => {
  for (const [address, sentences] of [
    [
      '/terms/GeneralTerms',
      [
        'You must be 18 years of age or older and not be a Prohibited Person to use the Services, other than to view the App without transacting.',
        'The Company may utilize certain tools, such as IP-based geofencing, to enforce the above restrictions. A visitor whose location appears to be in a Prohibited Jurisdiction may view the App but may not transact through it, and nothing in the App is offered to them. By transacting through the Services and/or the App, you represent that you are not a Prohibited Person.',
      ],
    ],
    [
      '/terms/PrivacyNotice',
      [
        'We use the country and region derived from the IP address to show a notice to visitors from Prohibited Jurisdictions and to block their transactions, and we and our providers keep the logs needed to secure and operate the App.',
      ],
    ],
  ] as const) {
    await page.goto(address);
    for (const sentence of sentences) await expect(page.getByText(sentence)).toBeVisible();
  }
});

test('app.diversifi.tech/terms lists the five documents the footer links', async ({ page }) => {
  await page.goto('/terms');
  await expect(page.getByRole('heading', { name: 'Terms', exact: true })).toBeVisible();
  const footerLinks = await (async () => {
    await page.goto('/');
    return page
      .getByRole('navigation', { name: 'terms' })
      .getByRole('link')
      .evaluateAll((links) => links.map((link) => [link.textContent, link.getAttribute('href')]));
  })();
  expect(footerLinks).toHaveLength(5);
  await page.goto('/terms');
  for (const [label, href] of footerLinks) {
    await expect(page.getByRole('link', { name: label!, exact: true })).toHaveAttribute(
      'href',
      href!
    );
  }
});

/**
 * Requirement (bug report of 2026-12-26: in a 390 px wide window the General Terms title read "General        Terms
 * and"): on the General Terms, the DFiUSD Terms and the Mint User Agreement, a heading that wraps on a phone keeps
 * ordinary spaces between its words.
 *
 * Plain version: the test opens the three documents at phone width and checks that no two words of a heading stand
 * further apart than one space.
 */
for (const address of ['/terms/GeneralTerms', '/terms/DFiUSDTerms', '/terms/DFiUSDMintUserTerms']) {
  test(`on a phone, the headings of ${address} keep ordinary spaces between their words`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(address);
    const headings = page.getByRole('main').getByRole('heading');
    await expect(headings.first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));

    const drawnHeadings = await headings.evaluateAll((elements) =>
      elements.map((heading) => {
        const pen = document.createElement('canvas').getContext('2d')!;
        pen.font = getComputedStyle(heading).font;
        const words: DOMRect[] = [];
        const texts = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
        while (texts.nextNode()) {
          for (const word of texts.currentNode.nodeValue!.matchAll(/\S+/g)) {
            const range = document.createRange();
            range.setStart(texts.currentNode, word.index);
            range.setEnd(texts.currentNode, word.index + word[0].length);
            words.push(range.getBoundingClientRect());
          }
        }
        const gapsOnALine = words
          .slice(1)
          .map((word, index) => word.left - words[index].right)
          .filter((gap) => gap >= 0);
        return {
          text: heading.textContent,
          wraps: words[words.length - 1].top >= words[0].bottom,
          widestGapInSpaces: Math.max(0, ...gapsOnALine) / pen.measureText(' ').width,
        };
      })
    );

    // Only a heading that wraps can be stretched, so a page without one would prove nothing.
    expect(drawnHeadings.filter((heading) => heading.wraps)).not.toEqual([]);
    expect(drawnHeadings.filter((heading) => heading.widestGapInSpaces > 1.2)).toEqual([]);
  });
}

/**
 * Requirement (bug report of 2026-12-26: on an iPhone the lines of the USD Prime terms ran past the side of the screen
 * until the reader slid the page): the text of the USD Prime terms fits the width of an iPhone and the page does not
 * slide sideways.
 *
 * Plain version: the test opens the USD Prime terms at phone width, tries to slide the page sideways, and checks that
 * the page stays where it is and that no line ends past the side of the screen.
 */
test('on a phone, the USD Prime terms fit the screen and do not slide sideways', async ({
  page,
}) => {
  // The narrowest iPhone window, a small one with its display zoomed: lines that fit it fit every wider one.
  const screenWidth = 320;
  await page.setViewportSize({ width: screenWidth, height: 844 });
  await page.goto('/terms/USDPrimeTerms');
  const terms = page.getByRole('main');
  await expect(
    terms.getByRole('heading', { name: 'USD Prime Vault Terms and Conditions' })
  ).toBeVisible();

  const drawnTexts = await drawnTextsOf(terms);
  // Only a contract address is too long for its line, so a page without one would prove nothing.
  expect(drawnTexts.filter(({ text }) => /^0x[0-9a-f]{40}$/i.test(text))).not.toEqual([]);
  expect(drawnTexts.filter(({ rightEdge }) => rightEdge > screenWidth)).toEqual([]);

  const slidBy = await page.evaluate(() => {
    window.scrollTo({ left: document.documentElement.scrollWidth, behavior: 'instant' });
    return window.scrollX;
  });
  expect(slidBy).toBe(0);
});

/**
 * Requirement (report of 2026-12-27: in a 1440 px wide window every terms page stood 32 px from the left edge, with the
 * right third of the window empty): on a wide window the terms list and the five documents sit in the middle, as their
 * words are drawn, not only the box around them.
 *
 * Plain version: the test opens each terms page in a wide window and checks that the empty space on the left of its
 * words is the same as on the right.
 */
for (const address of [
  '/terms',
  '/terms/GeneralTerms',
  '/terms/USDPrimeTerms',
  '/terms/PrivacyNotice',
  '/terms/DFiUSDTerms',
  '/terms/DFiUSDMintUserTerms',
]) {
  test(`on a wide window, ${address} sits in the middle`, async ({ page }) => {
    const windowWidth = 1440;
    await page.setViewportSize({ width: windowWidth, height: 900 });
    await page.goto(address);
    const terms = page.getByRole('main');
    await expect(terms.getByRole('heading').first()).toBeVisible();

    const drawnTexts = await drawnTextsOf(terms);
    const spaceOnTheLeft = Math.min(...drawnTexts.map(({ leftEdge }) => leftEdge));
    const spaceOnTheRight = windowWidth - Math.max(...drawnTexts.map(({ rightEdge }) => rightEdge));
    // A page whose lines fill the window has the same space on both sides wherever it stands, so it would prove nothing.
    expect(spaceOnTheLeft + spaceOnTheRight).toBeGreaterThan(windowWidth / 4);
    expect(Math.abs(spaceOnTheLeft - spaceOnTheRight)).toBeLessThanOrEqual(2);
  });
}
