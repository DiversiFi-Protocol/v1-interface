import { useMemo } from 'react';

import { type Address, parseUnits } from 'viem';
import { useReadContracts } from 'wagmi';

import { reserveManagerAbi } from '@/abi/reserveManager';
import { RESERVE_MANAGER_ADDRESS, RESERVE_MANAGER_IS_V2 } from '@/constants/contracts';
import { BACKED_TOKEN } from '@/constants/tokens';

/** Bits in the reserve manager's 96.96 fixed point, which fees are stored in. */
const FIXED_POINT_SHIFT = 96n;
/** Shifts a 0.88 allocation into 96.96: `ReserveMath.ALLOCATION_SHIFT`. */
const ALLOCATION_SHIFT = 8n;

export type TargetAssetParams = {
  assetAddress: Address;
  /** The asset's share of the basket in 0.88 fixed point; the list sums to `type(uint88).max`. */
  targetAllocationQ88: bigint;
  decimals: number;
};

export type MintDeposit = {
  assetAddress: Address;
  decimals: number;
  /** Exactly what `mint` transfers from the wallet, in the asset's own units. */
  amount: bigint;
  /** What the reserve manager books for that transfer, at DECIMAL_SCALE. */
  amountScaled: bigint;
};

export type MintRequirement = {
  mintAmount: bigint;
  /** The reserve manager's DECIMAL_SCALE, which every `...Scaled` figure is denominated in. */
  decimalScale: number;
  /** The fee charged on top of the mint, in index tokens. */
  fee: bigint;
  /** The fee rate the fee was worked out at, in 96.96 fixed point. */
  compoundingMintFeeQ96: bigint;
  deposits: MintDeposit[];
  /** How much the mint grows total reserves by, which is what the reserve cap is checked on. */
  totalReservesIncreaseScaled: bigint;
  /**
   * The smallest `mintAmount + fee` the reserve manager accepts: one unit of every target asset,
   * at DECIMAL_SCALE. Below it, `mint` reverts MintTooSmall whatever the wallet holds.
   */
  minimumTrueMintAmount: bigint;
  /** The smallest `mintAmount` that clears `minimumTrueMintAmount` once the fee is added. */
  smallestMintAmount: bigint;
  /** True when `mint` would revert MintTooSmall for this amount. */
  isTooSmall: boolean;
};

const scaleDecimals = (value: bigint, currentScale: number, targetScale: number) => {
  if (currentScale === targetScale) return value;
  if (currentScale < targetScale) return value * 10n ** BigInt(targetScale - currentScale);
  return value / 10n ** BigInt(currentScale - targetScale);
};

export const scaleDecimalsUp = (value: bigint, currentScale: number, targetScale: number) => {
  if (currentScale <= targetScale) return scaleDecimals(value, currentScale, targetScale);
  const factor = 10n ** BigInt(currentScale - targetScale);
  return (value + factor - 1n) / factor;
};

/**
 * What `ReserveManagerV2.mint(mintAmount)` will pull from the wallet, per asset, to the unit.
 *
 * Integer arithmetic only, line for line with the contract:
 *
 *   fee                 = fromFixed(mintAmount * compoundingMintFeeQ96)
 *   trueMintAmount      = mintAmount + fee
 *   targetDepositScaled = fromFixed(allocationToFixed(targetAllocationQ88) * trueMintAmount)
 *   trueDeposit         = scaleDecimalsUp(targetDepositScaled + 1, DECIMAL_SCALE, decimals)
 *
 * where `fromFixed` is `>> 96` and `allocationToFixed` is `<< 8`. The `+ 1` and the upward
 * scaling are the contract rounding the deposit UP, so the ledger credit strictly exceeds the
 * floored target. An allowance sized any other way is a guess, and a guess that lands below
 * this by one unit reverts the whole mint with ERC20InsufficientAllowance.
 *
 * This replaced a float product rounded to four decimals, which is how a 199.97 DFiUSD mint on
 * the localnet approved 80,389,900 raw mUSDC for a transfer of 80,389,950.
 *
 * The v1 reserve manager rounds as `scaleDecimals(targetDepositScaled) + 1`. That is identical
 * for every asset with no more decimals than DECIMAL_SCALE, and at most one unit of the finer
 * scale larger for an asset with more - so for v1 this is never short, only an unnoticeable
 * hair over for such an asset.
 *
 * Plain version: minting takes a slice of each token, plus a fee, and the contract rounds each
 * slice up. This does exactly the same whole-number sums, so the app asks you to approve the
 * exact amount the contract will take - not a rounded number that can come up short.
 */
export const mintRequirement = ({
  mintAmount,
  compoundingMintFeeQ96,
  targetAssetParams,
  decimalScale,
}: {
  mintAmount: bigint;
  compoundingMintFeeQ96: bigint;
  targetAssetParams: readonly TargetAssetParams[];
  decimalScale: number;
}): MintRequirement => {
  const fee = (mintAmount * compoundingMintFeeQ96) >> FIXED_POINT_SHIFT;
  const trueMintAmount = mintAmount + fee;

  const deposits = targetAssetParams.map(({ assetAddress, targetAllocationQ88, decimals }) => {
    const targetDepositScaled =
      ((targetAllocationQ88 << ALLOCATION_SHIFT) * trueMintAmount) >> FIXED_POINT_SHIFT;
    const amount = scaleDecimalsUp(targetDepositScaled + 1n, decimalScale, decimals);
    return {
      assetAddress,
      decimals,
      amount,
      amountScaled: scaleDecimals(amount, decimals, decimalScale),
    };
  });

  /*
   * The contract's MintTooSmall floor, line for line:
   *
   *   minimumMintAmountScaled += decimals < DECIMAL_SCALE ? scaleDecimals(1, decimals, DECIMAL_SCALE) : 1
   *   require(trueMintAmount >= minimumMintAmountScaled, MintTooSmall())
   *
   * Every deposit is rounded up to at least one unit of its asset, so a mint smaller than one unit
   * of each would put more into the reserves than it mints. The form used to offer such a mint, and
   * the reserve manager refused it every time.
   */
  const minimumTrueMintAmount = targetAssetParams.reduce(
    (sum, { decimals }) =>
      sum + (decimals < decimalScale ? 10n ** BigInt(decimalScale - decimals) : 1n),
    0n
  );
  const feeFor = (amount: bigint) => (amount * compoundingMintFeeQ96) >> FIXED_POINT_SHIFT;
  // The fee only helps, so the floor less its fee is a lower bound; step up to the first that fits.
  let smallestMintAmount =
    (minimumTrueMintAmount << FIXED_POINT_SHIFT) /
    ((1n << FIXED_POINT_SHIFT) + compoundingMintFeeQ96);
  if (smallestMintAmount < 1n) smallestMintAmount = 1n;
  while (smallestMintAmount + feeFor(smallestMintAmount) < minimumTrueMintAmount) {
    smallestMintAmount += 1n;
  }

  return {
    mintAmount,
    decimalScale,
    fee,
    compoundingMintFeeQ96,
    deposits,
    totalReservesIncreaseScaled: deposits.reduce((sum, deposit) => sum + deposit.amountScaled, 0n),
    minimumTrueMintAmount,
    smallestMintAmount,
    isTooSmall: trueMintAmount < minimumTrueMintAmount,
  };
};

/** A typed index-token amount as the integer `mint` is called with, or null if it is not one. */
export const parseMintAmount = (amount: string): bigint | null => {
  if (amount.trim() === '') return null;
  try {
    const parsed = parseUnits(amount.trim(), BACKED_TOKEN.decimals);
    return parsed > 0n ? parsed : null;
  } catch {
    return null;
  }
};

/**
 * The exact mint requirement for a typed amount, read against the reserve manager's own target list, fee and decimal
 * scale. The target list is `getTargetAssetParams`, the list `mint` loops over. Undefined until all three read, and
 * never read off v2: a requirement built on a fee or scale that did not read is a wrong number with nothing to say so,
 * and approvals are sized from it.
 */
export function useMintRequirement({ amount }: { amount: string }) {
  const query = useReadContracts({
    contracts: [
      {
        address: RESERVE_MANAGER_ADDRESS,
        abi: reserveManagerAbi,
        functionName: 'getTargetAssetParams',
      },
      {
        address: RESERVE_MANAGER_ADDRESS,
        abi: reserveManagerAbi,
        functionName: 'getCompoundingMintFeeQ96',
      },
      { address: RESERVE_MANAGER_ADDRESS, abi: reserveManagerAbi, functionName: 'DECIMAL_SCALE' },
    ],
    query: { enabled: RESERVE_MANAGER_IS_V2, refetchInterval: 10_000, staleTime: 10_000 },
  });

  const [paramsRead, feeRead, scaleRead] = query.data ?? [];
  const targetAssetParams =
    paramsRead?.status === 'success'
      ? (paramsRead.result as readonly TargetAssetParams[])
      : undefined;
  const compoundingMintFeeQ96 =
    feeRead?.status === 'success' ? (feeRead.result as bigint) : undefined;
  const decimalScale = scaleRead?.status === 'success' ? Number(scaleRead.result) : undefined;

  const mintAmount = parseMintAmount(amount);

  const requirement = useMemo(() => {
    if (
      mintAmount == null ||
      targetAssetParams == null ||
      compoundingMintFeeQ96 == null ||
      decimalScale == null
    ) {
      return undefined;
    }
    return mintRequirement({ mintAmount, compoundingMintFeeQ96, targetAssetParams, decimalScale });
  }, [mintAmount, targetAssetParams, compoundingMintFeeQ96, decimalScale]);

  return { requirement, targetAssetParams, isLoading: query.isLoading };
}
