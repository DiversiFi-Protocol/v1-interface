import type { Address, PublicClient } from 'viem';

import { usdPrimeLensAbi } from '@/abi/usdPrimeLens';

/**
 * What the USD Prime lens projects the vault earns from today's investments (dfi-vaults'
 * `docs/reference/usd-prime-lens.md` owns the figures).
 *
 * Plain version: the rate you would expect over a year if today's investments and their rates stayed as they are.
 */
export type ProjectedRate = {
  /** The yearly growth after the performance fee, compounded each second, as a fraction (0.02 is 2%). */
  netYearlyRate: number;
  /** The same before the performance fee. */
  grossYearlyRate: number;
  /**
   * The lens could not read Aave's balance or its rate and counted what it could not read as 0. A missing balance
   * leaves the total too low and the rates off either way; a missing rate leaves only the rates too low.
   */
  isPartial: boolean;
};

/** `IUsdPrimeLens.investments().slices`: cash first, then the venue (Aave), then the borrowers. */
export const VENUE_SLICE_INDEX = 1;
/** `IDFIVault.Status.Impaired`. */
export const STATUS_IMPAIRED = 1;

/** The lens quotes a rate without compounding; measured rates are yearly growth, so this one is stated the same way. */
export const yearlyGrowth = (aprWad: bigint) => Math.expm1(Number(aprWad) / 1e18);

/** The vault a lens reads, so a lens listed under the wrong vault is never shown as this one's. */
export const readLensVault = (client: PublicClient, lens: Address) =>
  client.readContract({ address: lens, abi: usdPrimeLensAbi, functionName: 'vault' });

export const readProjectedRate = async (
  client: PublicClient,
  lens: Address,
  blockNumber: bigint
): Promise<ProjectedRate> => {
  const investments = await client.readContract({
    address: lens,
    abi: usdPrimeLensAbi,
    functionName: 'investments',
    blockNumber,
  });
  return {
    netYearlyRate: yearlyGrowth(investments.projectedNetAprWad),
    grossYearlyRate: yearlyGrowth(investments.projectedAprWad),
    isPartial: investments.slices[VENUE_SLICE_INDEX].allocation.status === STATUS_IMPAIRED,
  };
};
