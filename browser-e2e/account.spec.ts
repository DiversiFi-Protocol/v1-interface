import { erc20Abi } from 'viem';

import { usdPrimeVaultAbi } from '../src/abi/usdPrimeVault';
import { dollarsText, shortAddress, unitsText } from './accountFigures';
import { ACCOUNTS, balanceOf, onSnapshot, publicClient, RPC_URL, sendAs, USD_PRIME } from './chain';
import { expect, test } from './test';
import {
  asOperator,
  giveShares,
  onContractRead,
  settleDeposits,
  usdc,
  worthOf,
} from './usdPrimeChain';
import { openConnected } from './wallet';

/**
 * The account block at the top of the side menu and the Account page it opens (`src/design/AccountBlock.tsx`,
 * `src/pages/Account/`), on the e2e chain, which lists USD Prime and has no DFiUSD pool and no indexer. Every
 * expected figure is worked out here from the vault's own answers.
 *
 * Intent: the top left of the menu holds "My Account", with the wallet's address in small text and the total value of
 * its DiversiFi holdings, and links to a page of figures about the account. That page has no settings panel.
 *
 * Intent: the total is called "total in DiversiFi" in both places, and the icon beside it says what it counts
 * (docs/decisions/2026-12-27-account-total-counts-only-diversifi-products.md).
 *
 * Plain version: this checks the account box at the top of the menu shows your address and how much you have, and
 * that pressing it opens a page with the details, on a computer and on a phone.
 */
const vaultPath = `/vaults/${USD_PRIME.vault}`;
const holder = ACCOUNTS.whitelistedDepositor;
const PHONE = { width: 390, height: 844 };

const tokenSymbol = (token: `0x${string}`) =>
  publicClient.readContract({ address: token, abi: erc20Abi, functionName: 'symbol' });

test('the account block shows the address and the account total, and opens the account page with its figures', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await giveShares(holder, '1000');
    const shares = await balanceOf(USD_PRIME.vault, holder);
    const worth = await worthOf(shares);
    const oneShareWorth = await worthOf(10n ** 18n);
    const [shareSymbol, assetSymbol] = await Promise.all([
      tokenSymbol(USD_PRIME.vault),
      tokenSymbol(USD_PRIME.usdc),
    ]);
    const total = dollarsText(worth, 6);

    await openConnected(page, vaultPath, holder);
    const block = page.getByTestId('app-menu').getByTestId('account-block');
    await expect(block).toContainText('My Account');
    await expect(block.getByTestId('account-block-address')).toHaveText(shortAddress(holder));
    await expect(block.getByTestId('account-block-total')).toHaveText(total);
    await expect(block).toContainText('total in DiversiFi');
    await expect(block).not.toHaveAttribute('aria-current');

    await block.click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByTestId('account-page')).toBeVisible();
    await expect(block).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('account-page').getByRole('heading')).toHaveText([
      'My Account.',
      'total in DiversiFi',
      'points',
      'vaults',
    ]);

    await expect(page.getByTestId('account-address')).toHaveText(holder);
    await expect(page.getByTestId('account-total')).toHaveText(total);
    await expect(page.getByTestId('account-total-info-text')).toHaveText(
      'Counts your vault positions.'
    );
    // USD Prime is the only DiversiFi holding on this network, so it is the whole total.
    const holdings = page.getByTestId('account-holding');
    await expect(holdings).toHaveCount(1);
    await expect(holdings).toHaveAttribute('data-holding', USD_PRIME.vault.toLowerCase());
    await expect(holdings.getByTestId('account-holding-value')).toHaveText(total);
    await expect(holdings.getByTestId('account-holding-share')).toHaveText('100.0%');

    const position = page.getByTestId('account-vault');
    await expect(position.getByTestId('account-vault-shares')).toHaveText(
      `${unitsText(shares, 18)} ${shareSymbol}`
    );
    await expect(position.getByTestId('account-vault-share-value')).toHaveText(
      `${unitsText(oneShareWorth, 6, 6)} ${assetSymbol}`
    );
    await expect(position.getByTestId('account-vault-position')).toHaveText(
      `${unitsText(shares, 18)} ${shareSymbol} ≈ ${unitsText(worth, 6)} ${assetSymbol}`
    );
  });
});

test('shares in a withdrawal request still count in the total, and the page lists the request', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await giveShares(holder, '1000');
    const requested = 400n * 10n ** 18n;
    await sendAs(holder, {
      address: USD_PRIME.vault,
      abi: usdPrimeVaultAbi,
      functionName: 'requestRedeem',
      args: [requested, holder, holder, usdc('10')],
    });
    const [held, shareSymbol, assetSymbol] = await Promise.all([
      balanceOf(USD_PRIME.vault, holder),
      tokenSymbol(USD_PRIME.vault),
      tokenSymbol(USD_PRIME.usdc),
    ]);
    const [heldWorth, requestedWorth] = await Promise.all([worthOf(held), worthOf(requested)]);
    const total = dollarsText(heldWorth + requestedWorth, 6);
    // The request moved the shares out of the wallet; a total of the wallet alone would read less.
    expect(dollarsText(heldWorth, 6)).not.toEqual(total);

    await openConnected(page, vaultPath, holder);
    const block = page.getByTestId('app-menu').getByTestId('account-block');
    await expect(block.getByTestId('account-block-total')).toHaveText(total);
    await block.click();
    await expect(page.getByTestId('account-total')).toHaveText(total);
    await expect(page.getByTestId('account-vault')).toContainText(
      `Withdrawal waiting to settle: ${unitsText(requested, 18)} ${shareSymbol} ≈ ${unitsText(requestedWorth, 6)} ${assetSymbol}`
    );
  });
});

test('on a phone the drawer holds the account block, which opens the account page and folds away', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await giveShares(holder, '1000');
    const total = dollarsText(await worthOf(await balanceOf(USD_PRIME.vault, holder)), 6);

    await page.setViewportSize(PHONE);
    await openConnected(page, vaultPath, holder);
    const menu = page.getByTestId('app-menu');
    const block = menu.getByTestId('account-block');
    await expect(block).not.toBeInViewport();
    await page.getByRole('button', { name: 'menu', exact: true }).click();
    await expect(block).toBeInViewport();
    await expect(block.getByTestId('account-block-address')).toHaveText(shortAddress(holder));
    await expect(block.getByTestId('account-block-total')).toHaveText(total);

    await block.click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByTestId('account-total')).toHaveText(total);
    await expect(block).not.toBeInViewport();
    await expect(page.getByRole('button', { name: 'menu', exact: true })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
  });
});

// Intent: without a wallet the block offers to connect one, and the page shows no figures.
test('without a wallet the block opens the wallet list, and the account page asks for a wallet', async ({
  page,
}) => {
  await page.goto(vaultPath);
  const block = page.getByTestId('app-menu').getByTestId('account-block');
  await expect(block).toContainText('My Account');
  await expect(block).toContainText('connect wallet');
  await expect(block.getByTestId('account-block-total')).toHaveCount(0);
  await block.click();
  await expect(page.getByRole('button', { name: 'MetaMask' })).toBeVisible();

  await page.goto('/account');
  await expect(page.getByTestId('account-page')).toContainText(
    'Connect a wallet to see your account.'
  );
  await expect(page.getByTestId('account-page').getByRole('heading')).toHaveText(['My Account.']);
  await expect(page.getByTestId('account-total')).toHaveCount(0);
  await expect(page.getByTestId('account-points')).toHaveCount(0);
});

// Intent: the block is on every page, and without a wallet it has no position to read, so a page that shows no vault
// reads none.
test('without a wallet, a page that shows no vault reads none for the account block', async ({
  page,
}) => {
  const vault = USD_PRIME.vault.slice(2).toLowerCase();
  const vaultReads: string[] = [];
  page.on('request', (request) => {
    const body = request.postData()?.toLowerCase() ?? '';
    if (new URL(request.url()).origin === new URL(RPC_URL).origin && body.includes(vault)) {
      vaultReads.push(body);
    }
  });
  await page.goto('/account');
  await expect(page.getByTestId('app-menu').getByTestId('account-block')).toContainText(
    'connect wallet'
  );
  await page.waitForLoadState('networkidle');
  expect(vaultReads).toEqual([]);
});

// Intent: while a part has not read, the total is a dash, never a partial sum presented as the whole
// (docs/decisions/2026-12-19-account-block-at-the-top-of-the-menu.md).
test('a vault that does not answer leaves the total a dash, not a smaller figure', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await giveShares(holder, '1000');
    // Every read of the vault is refused, so its position never reads.
    await onContractRead(page, USD_PRIME.vault, '0x', (route, id) =>
      route.fulfill({
        json: { jsonrpc: '2.0', id, error: { code: -32000, message: 'refused by the test' } },
      })
    );
    await openConnected(page, '/', holder);
    const block = page.getByTestId('app-menu').getByTestId('account-block');
    await block.click();
    await expect(page.getByTestId('account-vault')).toContainText(
      'This vault did not answer. Its figures will show when it does.'
    );
    await expect(page.getByTestId('account-total')).toHaveText('-');
    await expect(block.getByTestId('account-block-total')).toHaveText('-');
    await expect(
      page.getByTestId('account-holding').getByTestId('account-holding-value')
    ).toHaveText('-');
  });
});

// Intent: a holding worth nothing is not listed.
test('a wallet with nothing in it reads a total of zero and lists no holding', async ({ page }) => {
  expect(await balanceOf(USD_PRIME.vault, holder)).toBe(0n);
  await openConnected(page, '/account', holder);
  await expect(page.getByTestId('account-total')).toHaveText('$0.00');
  await expect(page.getByTestId('account-holding')).toHaveCount(0);
});

// Intent: the same words, which are about zero and not about money that is there but cannot be counted: a frozen
// wallet's settled deposit reads as no shares until it is collected.
test('a position worth at least zero stays listed, since some of it is not counted', async ({
  page,
}) => {
  await onSnapshot(async () => {
    await sendAs(holder, {
      address: USD_PRIME.usdc,
      abi: erc20Abi,
      functionName: 'approve',
      args: [USD_PRIME.vault, usdc('500')],
    });
    await sendAs(holder, {
      address: USD_PRIME.vault,
      abi: usdPrimeVaultAbi,
      functionName: 'requestDeposit',
      args: [usdc('500'), holder, holder, usdc('10')],
    });
    await settleDeposits();
    await asOperator({
      address: USD_PRIME.vault,
      abi: usdPrimeVaultAbi,
      functionName: 'setFrozen',
      args: [holder, true],
    });

    await openConnected(page, '/account', holder);
    await expect(page.getByTestId('account-total')).toHaveText('at least $0.00');
    await expect(page.getByTestId('account-holding-value')).toHaveText(['at least $0.00']);
  });
});

// Intent: a build that names no indexer cannot know the wallet's points, so it shows a dash and claims no figure.
test('without an indexer the points read as a dash, never as zero', async ({ page }) => {
  await openConnected(page, vaultPath, holder);
  const block = page.getByTestId('app-menu').getByTestId('account-block');
  await expect(block.getByTestId('account-block-points')).toHaveText('- points');
  await block.click();
  await expect(page.getByTestId('account-points')).toHaveText('-');
  await expect(page.getByTestId('account-page')).toContainText(
    'Points are not served on this network yet.'
  );
});
