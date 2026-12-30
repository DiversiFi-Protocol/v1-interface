import type { Request } from '@playwright/test';
import { encodeFunctionData, parseAbi, parseEther } from 'viem';

import { ACCOUNTS } from './chain';
import { RESERVE, startSepoliaCopy } from './sepoliaCopy';
import { answerAsAccepted } from './termsWindow';
import { expect, test } from './test';
import { openConnected } from './wallet';

/*
 * Redeeming DFiUSD v1, on the testnet build and a private copy of Sepolia's reserve. The mainnet build redeems with
 * the same code at the same contract.
 */
const REDEEM = parseAbi(['function burn(uint256 burnAmount, bool unsafe, bytes forwardData)']);

let sepolia: Awaited<ReturnType<typeof startSepoliaCopy>>;
test.beforeAll(async () => {
  sepolia = await startSepoliaCopy();
});
test.afterAll(() => sepolia.stop());

// Intent, from a repaired bug: redeeming asks the wallet for the redemption only, with no approval of the reserve's
// coins, which the reserve pays out and never takes. It asked for them only of a visitor who typed after the page had
// read what the wallet lets the reserve spend, so this one types once every read is answered.
test('redeeming asks the wallet for the redemption only', async ({ page }) => {
  const { everyReadAnswered } = await sepolia.answerPage(page);
  await answerAsAccepted(page, ACCOUNTS.screenedDepositor);
  await sepolia.giveDfiusd(ACCOUNTS.screenedDepositor, '90');
  await openConnected(page, '/', ACCOUNTS.screenedDepositor, sepolia.rpcUrl);
  const swapScreen = page.getByRole('region', { name: 'swap, mint and redeem' });
  await swapScreen.getByRole('tab', { name: 'mint & redeem' }).click();
  await expect(swapScreen.getByText('balance 90.00 DFiUSD')).toBeVisible();
  await everyReadAnswered();

  await swapScreen.getByRole('textbox', { name: 'you give' }).fill('5');
  await swapScreen.getByRole('button', { name: 'review redeem' }).click();
  await expect(swapScreen.getByTestId('dfiusd-wallet-requests')).toHaveText('redeem');

  const askedOfWallet: { to: string; data: string }[] = [];
  page.on('request', (request: Request) => {
    if (!request.url().startsWith(sepolia.rpcUrl)) return;
    const { method, params } = request.postDataJSON();
    if (method === 'eth_sendTransaction') askedOfWallet.push(params[0]);
  });
  await swapScreen.getByRole('button', { name: 'confirm', exact: true }).click();
  await expect(swapScreen.getByText('CONFIRMED', { exact: true })).toBeVisible();
  expect(askedOfWallet.map(({ to, data }) => ({ to, data }))).toEqual([
    {
      to: RESERVE,
      data: encodeFunctionData({
        abi: REDEEM,
        functionName: 'burn',
        args: [parseEther('5'), false, '0x'],
      }),
    },
  ]);
});
