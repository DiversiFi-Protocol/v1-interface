import type { Page } from '@playwright/test';
import { type Address, parseAbi, parseUnits } from 'viem';

import { ACCOUNTS, balanceOf, onSnapshot, publicClient, RPC_URL, sendAs, USD_PRIME } from './chain';
import { SITE_CHAIN_RPC_PATH } from './servers';
import { expect, test } from './test';

/**
 * The devnet wallet, the way Stephen uses it from a phone or a laptop without a wallet extension: the app served with
 * `VITE_DEVNET_WALLET=true` and opened over plain http on a host that is not localhost (`PLAIN_HTTP_HOST`), as on the
 * Tailscale address, reaching the chain only through the site's own address (`SITE_CHAIN_RPC_PATH`), since a phone
 * cannot reach the chain's own address on this computer. Nothing is injected into the page: the wallet is the app's
 * own, connected through "connect wallet", with its account chosen from the menu at the foot of the side menu, and
 * anvil signs.
 *
 * Plain version: this opens the test site the way another device does, picks a test account from the side menu,
 * connects, asks to put money into USD Prime and collects the shares, all with the wallet built into the test site.
 */
const vault = USD_PRIME.vault;
const whitelistedHolder = ACCOUNTS.whitelistedDepositor;
const screenedHolder = ACCOUNTS.screenedDepositor;

const coreAbi = parseAbi([
  'function settleDeposits(uint256 maxRequests) returns (uint256)',
  'function maxMint(address controller) view returns (uint256)',
]);
const usdc = (whole: string) => parseUnits(whole, 6);

/** The page's requests to the site's chain path, which the dev server forwards to the chain. */
const siteChainRpc = new RegExp(`${SITE_CHAIN_RPC_PATH}$`);

// A phone opening the hosted devnet reaches only the site: the chain's own port is refused, as it is there.
test.beforeEach(async ({ page }) => {
  const chainPort = new URL(RPC_URL).port;
  await page.route(
    (url) => url.port === chainPort,
    (route) => route.abort('connectionrefused')
  );
});

const connectedAs = (page: Page, account: Address) =>
  page.getByRole('button', { name: `connected as ${account}. disconnect` });

/** Connects the devnet wallet through the app's own connect button and wallet list. */
const connectDevnetWallet = async (page: Page) => {
  await page.getByRole('button', { name: 'connect wallet', exact: true }).first().click();
  await page.getByRole('button', { name: /Devnet wallet/ }).click();
};

test('over plain http, the devnet wallet connects, requests a whitelisted deposit and claims the shares', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await onSnapshot(async () => {
    await page.goto('/');
    // The page is where a phone on the Tailscale address finds itself: not a secure context, so no randomUUID.
    expect(
      await page.evaluate(() => ({
        secure: window.isSecureContext,
        randomUUID: typeof crypto.randomUUID,
      }))
    ).toEqual({ secure: false, randomUUID: 'undefined' });

    // The devnet has no DFiUSD pool: the app screen says so rather than reading contracts that are not there.
    await expect(page.getByTestId('dfiusd-not-on-chain')).toContainText(
      'DFiUSD is not on this network.'
    );
    await expect(page.getByRole('banner')).toContainText('DEVNET');

    // The picker lists the labelled roles first, and starts on the first of them.
    const picker = page.getByLabel('Devnet wallet account');
    await expect(picker).toHaveValue(whitelistedHolder);
    await expect(picker.locator('option').first()).toHaveText(/^Whitelisted depositor \(0x9965/);
    await expect(picker.locator('option')).toHaveCount(10);

    await connectDevnetWallet(page);
    await expect(connectedAs(page, whitelistedHolder)).toBeVisible();

    await page.getByRole('link', { name: 'go to USD Prime →' }).click();
    await expect(page).toHaveURL(new RegExp(`/vaults/${vault}$`));
    await expect(page.getByTestId('usd-prime-actions')).toHaveAttribute('data-route', 'vault');

    const deposit = page.getByTestId('usd-prime-deposit');
    await deposit.getByTestId('usd-prime-deposit-amount').fill('600');
    await expect(deposit.getByTestId('usd-prime-deposit-expected-fee')).not.toHaveText('-');
    const usdcBefore = await balanceOf(USD_PRIME.usdc, whitelistedHolder);
    await deposit.getByTestId('usd-prime-deposit-submit').click();
    await expect(deposit.getByTestId('usd-prime-deposit-amount')).toHaveValue('', {
      timeout: 60_000,
    });
    await expect(deposit.getByTestId('usd-prime-deposit-failure')).toHaveCount(0);
    expect(await balanceOf(USD_PRIME.usdc, whitelistedHolder)).toBe(usdcBefore - usdc('600'));
    const row = page.getByTestId('usd-prime-request').first();
    await expect(row).toHaveAttribute('data-status', 'queued');

    await sendAs(ACCOUNTS.operator, {
      address: vault,
      abi: coreAbi,
      functionName: 'settleDeposits',
      args: [10n],
    });
    await expect(row).toHaveAttribute('data-status', 'settled', { timeout: 45_000 });
    const claimable = await publicClient.readContract({
      address: vault,
      abi: coreAbi,
      functionName: 'maxMint',
      args: [whitelistedHolder],
    });
    expect(claimable).toBeGreaterThan(0n);
    await page.getByTestId('usd-prime-claim-shares').click();
    await expect(page.getByTestId('usd-prime-claim-shares')).toHaveCount(0, { timeout: 60_000 });
    expect(await balanceOf(vault, whitelistedHolder)).toBe(claimable);
    await expect(row).toContainText('Claimed.');

    // Choosing another account in the side menu reaches the app at once, and the choice outlives a reload.
    await page.getByLabel('Devnet wallet account').selectOption(screenedHolder);
    await expect(connectedAs(page, screenedHolder)).toBeVisible();
    await expect(page.getByTestId('usd-prime-actions')).toHaveAttribute('data-route', 'screened');
    await page.reload();
    await expect(connectedAs(page, screenedHolder)).toBeVisible();
    await expect(page.getByLabel('Devnet wallet account')).toHaveValue(screenedHolder);
  });

  expect(pageErrors).toEqual([]);
});

test('the devnet wallet refuses to connect when its RPC is not the devnet', async ({ page }) => {
  // The RPC answers a chain id other than 31337, as a mainnet node would.
  await page.route(siteChainRpc, async (route) => {
    const request = route.request();
    const body = request.method() === 'POST' ? request.postDataJSON() : undefined;
    if (body?.method !== 'eth_chainId') return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ jsonrpc: '2.0', id: body.id, result: '0x1' }),
    });
  });
  await page.goto('/');
  await connectDevnetWallet(page);
  await expect(page.getByRole('heading', { name: 'Connection Failed' })).toBeVisible();
  await expect(page.getByRole('banner').getByRole('button', { name: /connected as/ })).toHaveCount(
    0
  );
});

test('the devnet wallet asks its RPC again after the RPC could not be reached', async ({
  page,
}) => {
  // The RPC cannot be reached at first, as while anvil starts or the Tailscale link drops for a moment.
  let rpcReachable = false;
  await page.route(siteChainRpc, async (route) => {
    const request = route.request();
    const body = request.method() === 'POST' ? request.postDataJSON() : undefined;
    if (body?.method !== 'eth_chainId' || rpcReachable) return route.fallback();
    await route.abort('connectionrefused');
  });
  await page.goto('/');
  await connectDevnetWallet(page);
  await expect(page.getByRole('heading', { name: 'Connection Failed' })).toBeVisible();

  // Once the RPC answers, connecting again works without a reload.
  rpcReachable = true;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(connectedAs(page, whitelistedHolder)).toBeVisible();
});
