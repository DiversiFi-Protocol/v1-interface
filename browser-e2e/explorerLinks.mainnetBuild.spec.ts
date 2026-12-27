import type { Address } from 'viem';

import { expectExplorerLinks } from './explorerLinks';
import { expect, test } from './test';

/** The seven stablecoins the reserve on Ethereum holds: DAI, USDC, USDT, USDS, GHO, FDUSD and frxUSD. */
const ETHEREUM_COINS: Address[] = [
  '0x6B175474E89094C44Da98b954EedeAC495271d0F',
  '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  '0xdAC17F958D2ee523a2206206994597C13D831ec7',
  '0xdC035D45d973E3EC169d2276DDab16f1e407384F',
  '0x40D16FC0246aD3160Ccc09B8D0D3A2cD28aE6C2f',
  '0xc5f0f7b66764F6ec8C8Dff7BA683102295E16409',
  '0xCAcd6fd266aF91b8AeD52aCCc382b4e165586E29',
];

/* The mainnet build's links stay on Ethereum: Etherscan's own site, and the website's page of Ethereum's reserve. */
test('the mainnet build links to Etherscan and to the reserve page', async ({ page }) => {
  await expectExplorerLinks(page, {
    explorer: 'https://etherscan.io',
    coins: ETHEREUM_COINS,
  });
  await expect(page.getByRole('link', { name: 'check the reserve' })).toHaveAttribute(
    'href',
    'https://diversifi.tech/#reserve'
  );
});
