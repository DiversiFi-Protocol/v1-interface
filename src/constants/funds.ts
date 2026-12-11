import { Address, isAddress, isAddressEqual } from 'viem';

import { LOCAL_SAVINGS_FUNDS, type LocalSavingsFund } from './localDeployment';

/**
 * One savings fund: a savings vault (which is also its share token), the portfolio manager that
 * invests for it, the view lens that reads them and an optional underlying-share helper.
 * Several funds can share one reserve manager (`docs/reference/savings.md`).
 *
 * A fund is identified by its savings vault address. That is what the app puts in the URL
 * (`?fund=0x...`) and in every cache key, so nothing read for one fund is ever shown under another.
 *
 * Plain version: a fund is a vault plus the manager that invests its money. Several can share the
 * same reserve, and the vault's address is the fund's name everywhere in the app.
 */
export type Fund = LocalSavingsFund;

/**
 * Every savings fund on this chain, the record's own first. Empty on Ethereum and Sepolia, where the in-kind
 * system is not deployed, and on a local build whose deployment record names none. A fund that repeats another's
 * vault is dropped: the vault is the fund's identity.
 */
export const FUNDS: readonly Fund[] = LOCAL_SAVINGS_FUNDS.filter(
  (fund, index) =>
    LOCAL_SAVINGS_FUNDS.findIndex((other) =>
      isAddressEqual(other.savingsVault, fund.savingsVault)
    ) === index
);

/** The fund a page shows when the URL names none: the first in the list. */
export const PRIMARY_FUND: Fund | null = FUNDS[0] ?? null;

/** Whether this chain has more than one fund, which is when the app lets a saver choose. */
export const HAS_SEVERAL_FUNDS = FUNDS.length > 1;

/**
 * The fund whose savings vault is `vault`, or null when this chain has none at that address (or
 * `vault` is not an address at all). Compared case-insensitively, the `0x` prefix included, since a
 * pasted link may carry any casing (fuzz finding L05-1: `0X8a79...` was refused as unknown).
 */
export const findFund = (vault: string | null | undefined): Fund | null => {
  if (vault == null) return null;
  const withLowercasePrefix = vault.replace(/^0X/, '0x');
  if (!isAddress(withLowercasePrefix, { strict: false })) return null;
  return FUNDS.find((fund) => isAddressEqual(fund.savingsVault, withLowercasePrefix)) ?? null;
};

/** The fund whose portfolio manager is `manager`, or null when no fund here has it. */
export const findFundByManager = (manager: Address): Fund | null =>
  FUNDS.find((fund) => isAddressEqual(fund.portfolioManager, manager)) ?? null;
