import type { Address } from 'viem';

/**
 * The accounts the screening oracle flagged since the page opened (`ComplianceProvider`, which disconnects them). Kept
 * past the disconnect, so a transaction flow that was already running cannot send its next step.
 */
const highRiskAccounts = new Set<string>();

export const markHighRiskAccount = (account: Address) => {
  highRiskAccounts.add(account.toLowerCase());
};

export const isHighRiskAccount = (account: Address) => highRiskAccounts.has(account.toLowerCase());
