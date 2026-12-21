import type { VaultOverview } from '@/lib/vaults/overview';

import type { VaultFormApproval } from './VaultActionForm';

/** The asset approval a vault's deposit form may ask for, for the form to say so first. */
export const assetApproval = (vault: VaultOverview): VaultFormApproval => ({
  symbol: vault.assetSymbol,
  decimals: vault.assetDecimals,
  allowance: vault.wallet?.assetAllowance,
});

/** What a deposit that comes to no shares is refused with, at today's price where it is an estimate. */
export const noSharesRefusal = (vault: VaultOverview, isEstimate: boolean) =>
  `This comes to no ${vault.symbol} shares${isEstimate ? ' at today’s price' : ''}, so enter a larger amount.`;

/** What a withdrawal that pays nothing is refused with. */
export const noAssetRefusal = (vault: VaultOverview, isEstimate: boolean) =>
  `This pays no ${vault.assetSymbol}${isEstimate ? ' at today’s price' : ''}, so enter a larger amount.`;
