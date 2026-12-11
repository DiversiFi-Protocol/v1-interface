import type { Page } from '@playwright/test';

import { publicClient, onSnapshot, RPC_URL, testClient, USD_PRIME } from './chain';
import { expect, test } from './test';

/**
 * The app built with a vault list that names no lens for USD Prime (playwright.config.ts serves it that way), where the
 * vault's page keeps the rate measured from its share price.
 *
 * Plain version: without the contract that projects the rate, the page shows how fast one share has actually grown.
 */
const vaultPath = `/vaults/${USD_PRIME.vault}`;

/**
 * Makes the page's RPC answer as a node that holds state only from `oldestHeldBlock` on, as anvil does after reloading
 * a saved state: a call or a code read at an older block, or at `earliest`, gets anvil's own refusal, and every other
 * request reaches the chain. Block headers and logs are kept, as anvil keeps them.
 */
const forgetStateBefore = async (page: Page, oldestHeldBlock: bigint) => {
  const rpcOrigin = new URL(RPC_URL).origin;
  await page.route(
    (url) => url.origin === rpcOrigin,
    async (route) => {
      const message = route.request().postDataJSON() as {
        id: number;
        method: string;
        params: unknown[];
      };
      const readsState = message.method === 'eth_call' || message.method === 'eth_getCode';
      const block = readsState ? message.params[1] : undefined;
      const requestedBlock =
        block === 'earliest'
          ? 0n
          : typeof block === 'string' && block.startsWith('0x')
            ? BigInt(block)
            : undefined;
      if (requestedBlock == null || requestedBlock >= oldestHeldBlock) return route.fallback();
      await route.fulfill({
        json: {
          jsonrpc: '2.0',
          id: message.id,
          error: {
            code: -32602,
            message: `BlockOutOfRangeError: block height is ${oldestHeldBlock} but requested was ${requestedBlock}`,
          },
        },
      });
    }
  );
};

// Seen on the USD Prime devnet after a restart, where the page said "0.00% a year": the rate's window then starts at
// block 0, whose state the node no longer holds, and that read has to fail as the node answers it rather than come
// back as today's share price.
test("where the node no longer holds the vault's early state, the rate is called not measurable rather than 0%", async ({
  page,
}) => {
  await onSnapshot(async () => {
    // Over a week of chain history, so the rate is measured from block 0 instead of being called too new.
    await testClient.increaseTime({ seconds: 8 * 24 * 60 * 60 });
    await testClient.mine({ blocks: 1 });
    await forgetStateBefore(page, await publicClient.getBlockNumber());
    await page.goto(vaultPath);
    await expect(page.getByTestId('vault-page-share-price')).toContainText('USDC');
    await expect(page.getByTestId('vault-page-rate')).toHaveText('Not measurable here');
    await expect(page.getByText('Not enough price history to measure a rate.')).toBeVisible();
  });
});
