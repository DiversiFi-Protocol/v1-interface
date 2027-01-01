import { expectNetworkNamedBeforeConnecting, expectWalletSentToTheNetwork } from './networkWords';
import { test } from './test';

/* The mainnet build names Ethereum mainnet as its network, and never the testnet. */
const ETHEREUM = {
  label: 'ETHEREUM',
  inSentence: 'Ethereum mainnet',
  switchTo: 'Ethereum',
  neverSays: /sepolia|testnet/i,
};

test('the mainnet build names Ethereum before a wallet connects', async ({ page }) => {
  await expectNetworkNamedBeforeConnecting(page, ETHEREUM);
});

test('the mainnet build sends a wallet on another network to Ethereum', async ({ page }) => {
  await expectWalletSentToTheNetwork(page, ETHEREUM);
});
