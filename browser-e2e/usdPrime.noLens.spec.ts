import type { Page } from '@playwright/test';
import { encodeFunctionData, parseUnits } from 'viem';

import { usdPrimeVaultAbi } from '../src/abi/usdPrimeVault';
import {
  ACCOUNTS,
  balanceOf,
  publicClient,
  onSnapshot,
  RPC_URL,
  testClient,
  USD_PRIME,
} from './chain';
import { expect, test } from './test';
import {
  asTimelock,
  borrowerPositionOf,
  investPool,
  passTime,
  scheduleAdminChange,
  usdc,
  worthOf,
} from './usdPrimeChain';
import { openConnected } from './wallet';

/**
 * The app built with a vault list that names no lens for USD Prime (playwright.config.ts serves it that way), where the
 * vault's page keeps the rate measured from its share price and cannot quote a deposit's fee.
 *
 * Plain version: without the read-only helper contract, the page shows how fast one share has actually grown, and it
 * cannot say what a deposit would cost.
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

// The vault itself quotes no deposit fee, so without a lens there is nothing to set the request's max fee from.
test('with no lens listed, a deposit cannot be quoted or requested', async ({ page }) => {
  await openConnected(page, vaultPath, ACCOUNTS.whitelistedDepositor);
  const deposit = page.getByTestId('usd-prime-deposit');
  await deposit.getByTestId('usd-prime-deposit-amount').fill('500');
  await expect(deposit.getByTestId('usd-prime-deposit-blocker')).toHaveText(
    'The vault did not quote the fees for this amount.'
  );
  await expect(deposit.getByTestId('usd-prime-deposit-submit')).toBeDisabled();
});

// Intent: the rule that a vault list naming no lens of this vault gets no lens figures; Available now and its split
// come from the lens (the withdrawal-form decision record,
// docs/decisions/2026-12-13-usd-prime-withdrawal-form-says-what-can-be-paid-today.md).
test('with no lens listed, the withdrawal form shows no Available now line or split, and a large withdrawal is sent whole', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await investPool();
    const holder = ACCOUNTS.whitelistedDepositor;
    const sharesBefore = await balanceOf(USD_PRIME.vault, holder);
    await openConnected(page, vaultPath, holder);
    const withdrawal = page.getByTestId('usd-prime-withdrawal');
    await withdrawal.getByTestId('usd-prime-withdrawal-amount').fill('800');
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-expected-fee')).not.toHaveText('-');
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-available')).toHaveCount(0);
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-split')).toHaveCount(0);
    const submit = withdrawal.getByTestId('usd-prime-withdrawal-submit');
    await expect(submit).toHaveText('Request withdrawal');
    await submit.click();
    await expect(withdrawal.getByTestId('usd-prime-withdrawal-amount')).toHaveValue('', {
      timeout: 60_000,
    });
    expect(await balanceOf(USD_PRIME.vault, holder)).toBe(sharesBefore - parseUnits('800', 18));
  });
});

// Intent: a saver is warned before a loss and never shown a yearly rate with a one-time loss in it
// (`docs/decisions/2026-12-14-usd-prime-page-warns-savers-before-a-loss.md`). Neither may depend on the lens.
test('with no lens listed, a scheduled loss is still warned of, and a loss in the window turns the rate into a plain change', async ({
  page,
}) => {
  await onSnapshot(async () => {
    const ONE_SHARE = parseUnits('1', 18);
    const DAY_SECONDS = 86_400;
    await investPool();
    await passTime(40 * DAY_SECONDS);
    const windowStart = await publicClient.getBlock();
    // No block near 30 days back, so the window runs from the one 33 days back.
    await passTime(33 * DAY_SECONDS);
    const { counted } = await borrowerPositionOf(USD_PRIME.borrowerId);
    const writeDown = [USD_PRIME.borrowerId, counted - usdc('120')] as const;
    await scheduleAdminChange(
      USD_PRIME.vault,
      encodeFunctionData({ abi: usdPrimeVaultAbi, functionName: 'writeDown', args: writeDown }),
      5 * DAY_SECONDS
    );

    await page.goto(vaultPath);
    await expect(page.getByTestId('usd-prime-warning-title')).toContainText(
      'If no more is repaid, a loss of about 12% lands'
    );
    const rate = page.getByTestId('vault-page-rate');
    await expect(rate).toHaveText(/^\d\.\d\d% a year$/);

    await asTimelock({
      address: USD_PRIME.vault,
      abi: usdPrimeVaultAbi,
      functionName: 'writeDown',
      args: writeDown,
    });
    await page.reload();
    const change =
      Number(await worthOf(ONE_SHARE)) / Number(await worthOf(ONE_SHARE, windowStart.number)) - 1;
    await expect(rate).toHaveText(`${(change * 100).toFixed(2)}%`);
    await expect(page.getByTestId('vault-info').getByRole('term')).toContainText(['33-day change']);
  });
});
