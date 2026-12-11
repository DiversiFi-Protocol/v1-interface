import type { Address } from 'viem';

import { DECIMAL_SCALE } from '@/constants/tokens';

/**
 * How far the reserve basket sits from its target allocation, asset by asset.
 *
 * The reserve manager has no "on target" flag any more. Contracts PR #79 removed the
 * equalizer and its bounty, and with them the lens's flag, so nothing on chain answers the
 * question the allocation-change banner asks. What it does answer is every input: each listed
 * asset's target weight (`getCurrentAssetParams`), what it holds of each
 * (`getSpecificReservesScaled`) and what it holds in total (`getAvailableReservesScaled`), and
 * this module derives the drift from those the same way the contracts size a target.
 *
 * Each asset's target is `(targetAllocationQ88 << 8) * available >> 96`, the arithmetic
 * `swapTowardsTarget` sizes its moves against, and its drift is what it holds less that target.
 *
 * The basket counts as off target when the drifts' absolute values sum past a tolerance that is
 * the larger of two figures:
 *   - one billionth of the available reserves, which is the tolerance the removed on-chain flag
 *     applied to the same sum, so a basket the contracts used to call on target still reads so;
 *   - one raw unit of the coarsest listed asset for every listed asset, because a full pass of
 *     swaps brings each asset to its target only to within one raw unit of the coarsest listed
 *     asset (contracts PR #79), so a smaller tolerance would leave the banner up over a basket
 *     nobody can bring any closer.
 *
 * Plain version: every coin behind DFiUSD has a target share of the pile. This works out how
 * far each coin's real share is from its target. If the total gap is bigger than a tiny
 * allowance, the page says the basket is being changed.
 */

/** One listed asset's inputs, all at DECIMAL_SCALE except its own decimals. */
export type DriftInput = {
  address: Address;
  symbol: string;
  /** The token's own decimals, which decide how small a move of it can be. */
  decimals: number;
  /** The target weight in 0.88 fixed point, as the reserve manager stores it. */
  targetAllocationQ88: bigint;
  /** What the reserve manager holds of it, at DECIMAL_SCALE. */
  heldScaled: bigint;
};

export type AssetDrift = {
  address: Address;
  symbol: string;
  /** What the asset's target weight is in reserves right now, at DECIMAL_SCALE. */
  targetScaled: bigint;
  /** Held less target, at DECIMAL_SCALE: positive when the basket holds too much of it. */
  driftScaled: bigint;
  /** Its share of the available reserves, 0 to 1. */
  currentShare: number;
  /** Its target share, 0 to 1. */
  targetShare: number;
};

export type AllocationDrift = {
  assets: AssetDrift[];
  /** The sum of every asset's absolute drift, at DECIMAL_SCALE. */
  totalDriftScaled: bigint;
  /** The allowance `totalDriftScaled` is compared with, at DECIMAL_SCALE. */
  toleranceScaled: bigint;
  /** Whether the basket sits further from its target than the tolerance. */
  offTarget: boolean;
};

/** The removed on-chain flag's tolerance: one billionth of the available reserves. */
const RELATIVE_TOLERANCE_DIVISOR = 1_000_000_000n;

const Q88_TO_Q96_SHIFT = 8n;
const Q96_SHIFT = 96n;
const Q88 = 2 ** 88;

/** One raw unit of a token with `decimals`, at DECIMAL_SCALE, never below one scaled unit. */
const oneRawUnitScaled = (decimals: number): bigint =>
  decimals >= DECIMAL_SCALE ? 1n : 10n ** BigInt(DECIMAL_SCALE - decimals);

const absolute = (value: bigint): bigint => (value < 0n ? -value : value);

export const allocationDrift = ({
  assets,
  availableScaled,
}: {
  assets: DriftInput[];
  availableScaled: bigint;
}): AllocationDrift => {
  const drifts = assets.map(({ address, symbol, targetAllocationQ88, heldScaled }) => {
    const targetScaled = ((targetAllocationQ88 << Q88_TO_Q96_SHIFT) * availableScaled) >> Q96_SHIFT;
    return {
      address,
      symbol,
      targetScaled,
      driftScaled: heldScaled - targetScaled,
      currentShare: availableScaled === 0n ? 0 : Number(heldScaled) / Number(availableScaled),
      targetShare: Number(targetAllocationQ88) / Q88,
    };
  });

  const totalDriftScaled = drifts.reduce((sum, { driftScaled }) => sum + absolute(driftScaled), 0n);

  const coarsestUnitScaled = assets.reduce(
    (largest, { decimals }) =>
      oneRawUnitScaled(decimals) > largest ? oneRawUnitScaled(decimals) : largest,
    0n
  );
  const swapReachScaled = coarsestUnitScaled * BigInt(assets.length);
  const relativeToleranceScaled = availableScaled / RELATIVE_TOLERANCE_DIVISOR;
  const toleranceScaled =
    swapReachScaled > relativeToleranceScaled ? swapReachScaled : relativeToleranceScaled;

  return {
    assets: drifts,
    totalDriftScaled,
    toleranceScaled,
    offTarget: totalDriftScaled > toleranceScaled,
  };
};
