import { expect, test } from '@playwright/test';

/**
 * The terms the live site publishes, as the mainnet production bundle serves them (playwright.config.ts).
 *
 * Requirement (docs/decisions/2026-12-23-new-terms-published-without-savings-and-dfiusd.md): the General Terms, the
 * USD Prime terms with their schedule filled and a privacy notice are published and linked to each other, and
 * app.diversifi.tech/terms, the address the schedule names, lists them; no Diversified Savings terms are served; the
 * two DFiUSD documents are the ones that were live before.
 *
 * Plain version: the test follows the footer to the terms, reads the USD Prime schedule, opens the terms address, and
 * checks that the savings terms are absent and the DFiUSD terms are as they were.
 */
test('the footer opens the published terms, the USD Prime schedule is complete and the privacy notice is linked', async ({
  page,
}) => {
  await page.goto('/');
  const footer = page.getByRole('navigation', { name: 'terms' });
  const opened = page.waitForEvent('popup');
  await footer.getByRole('link', { name: 'General Terms', exact: true }).click();
  const terms = await opened;

  await expect(
    terms.getByRole('heading', { name: 'General Terms and Conditions', exact: true })
  ).toBeVisible();
  await expect(terms.getByText('Last updated: December 2026')).toBeVisible();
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
  await expect(terms.getByText('Last updated: December 2026')).toBeVisible();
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
  await expect(schedule).toContainText('Genesis Block or its team holds DiversiFi tokens');

  await schedule.getByRole('link', { name: 'DiversiFi Privacy Notice' }).click();
  await expect(terms.getByRole('heading', { name: 'Privacy Notice', exact: true })).toBeVisible();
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

test('the DFiUSD documents are the versions that were live before', async ({ page }) => {
  for (const [address, heading] of [
    ['/terms/DFiUSDTerms', 'DFIUSD Terms and Conditions'],
    ['/terms/DFiUSDMintUserTerms', 'DFIUSD Mint User Agreement'],
  ]) {
    await page.goto(address);
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await expect(page.getByText('Last updated: September 2025')).toBeVisible();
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
