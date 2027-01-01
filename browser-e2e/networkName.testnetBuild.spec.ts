import { expectNetworkNamedBeforeConnecting, expectWalletSentToTheNetwork } from './networkWords';
import { test } from './test';

/*
 * The testnet build, as `pnpm build:testnet` makes it for testnet.diversifi.tech. Intent: it names Sepolia as its
 * network everywhere it names one, so nobody takes its test coins and test reserves for real ones.
 */
const SEPOLIA = {
  label: 'SEPOLIA',
  inSentence: 'Sepolia testnet',
  switchTo: 'Sepolia',
  neverSays: /ethereum/i,
};

test('the testnet build names Sepolia before a wallet connects', async ({ page }) => {
  await expectNetworkNamedBeforeConnecting(page, SEPOLIA);
});

test('the testnet build sends a wallet on another network to Sepolia', async ({ page }) => {
  await expectWalletSentToTheNetwork(page, SEPOLIA);
});
