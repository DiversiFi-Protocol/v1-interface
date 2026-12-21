import { test as base } from '@playwright/test';

import { revertOpenSnapshots } from './chain';
import { PLAIN_HTTP_HOST } from './servers';

export { expect } from '@playwright/test';

/**
 * Playwright's `test`, with two fixtures every browser spec gets.
 *
 * - `chainLeftAsFound`: after each test, whatever the outcome, it reverts any chain snapshot the test's `onSnapshot`
 *   left open (`./chain.ts`), drops what the page sent and was not mined, and turns automatic mining back on. It needs
 *   no other fixture, so it sets up first and tears down last, once the page is closed and the app can send nothing
 *   more.
 * - `onlyTheLocalChain`: the page's requests to outside services (hosted RPCs, wallet relays) are refused, so a test
 *   depends only on the private chain and the dev server, reached as 127.0.0.1, localhost or `PLAIN_HTTP_HOST`.
 *
 * Plain version: a test that changes the test chain always puts it back afterwards, even when it failed, and the page
 * only ever talks to this computer.
 */
export const test = base.extend<{ chainLeftAsFound: void; onlyTheLocalChain: void }>({
  chainLeftAsFound: [
    // Playwright reads a fixture's dependencies from this destructuring; this one needs none.
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      await use();
      await revertOpenSnapshots();
    },
    { auto: true },
  ],
  onlyTheLocalChain: [
    async ({ page }, use) => {
      const thisComputer = ['127\\.0\\.0\\.1', 'localhost', PLAIN_HTTP_HOST.replaceAll('.', '\\.')];
      await page.route(new RegExp(`^https?://(?!(${thisComputer.join('|')})[:/])`), (route) =>
        route.abort()
      );
      await use();
    },
    { auto: true },
  ],
});
