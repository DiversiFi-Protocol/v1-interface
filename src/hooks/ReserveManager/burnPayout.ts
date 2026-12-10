import { useMemo } from 'react';

import type { Address, ContractFunctionParameters } from 'viem';
import { useReadContracts } from 'wagmi';

import { reserveManagerAbi } from '@/abi/reserveManager';
import { RESERVE_MANAGER_ADDRESS, RESERVE_MANAGER_IS_V2 } from '@/constants/contracts';

import { parseMintAmount as parseIndexTokenAmount } from './mintRequirement';
import { useReserveAssets } from './useReserveAssets';

/** Bits in the reserve manager's 96.96 fixed point, which fees and allocations are stored in. */
const FIXED_POINT_SHIFT = 96n;

export type BurnAssetReserve = {
  assetAddress: Address;
  symbol: string;
  decimals: number;
  /** What the reserve manager's ledger holds of the asset, at DECIMAL_SCALE. */
  specificReservesScaled: bigint;
};

export type BurnPayoutLine = {
  assetAddress: Address;
  symbol: string;
  decimals: number;
  /** Exactly what `burn` transfers to the wallet, in the asset's own units. */
  amount: bigint;
  /**
   * True when the holder's share of this asset is above zero but below one of its smallest units,
   * so the payout floors to nothing and the share stays in the reserves.
   */
  isLostToRounding: boolean;
};

export type BurnPayout = {
  burnAmount: bigint;
  /** The burn fee rate the payout was worked out at, in 96.96 fixed point. */
  burnFeeQ96: bigint;
  /** The fee kept from the payout, in index tokens. */
  fee: bigint;
  payouts: BurnPayoutLine[];
  /** True when not one asset pays out a single unit: the DFiUSD is burned for nothing. */
  paysNothing: boolean;
};

const scaleDecimals = (value: bigint, currentScale: number, targetScale: number) => {
  if (currentScale === targetScale) return value;
  if (currentScale < targetScale) return value * 10n ** BigInt(targetScale - currentScale);
  return value / 10n ** BigInt(currentScale - targetScale);
};

/**
 * What `ReserveManagerV2.burn(burnAmount, false, '0x')` pays out of each asset, to the unit.
 *
 * Integer arithmetic only, line for line with the contract:
 *
 *   fee                    = fromFixed(burnAmount * burnFeeQ96)
 *   trueBurnAmount         = burnAmount - fee
 *   currentAllocation      = toFixed(specificReservesScaled) / availableReservesScaled
 *   targetWithdrawalScaled = fromFixed(currentAllocation * trueBurnAmount)
 *   trueWithdrawal         = scaleDecimals(targetWithdrawalScaled, DECIMAL_SCALE, decimals)
 *
 * where `toFixed` is `<< 96` and `fromFixed` is `>> 96`, and every division floors. The last line
 * is where a six-decimal coin loses everything below 0.000001: a tiny burn's share of it is
 * floored to nothing and stays in the reserves, while an eighteen-decimal coin still pays out.
 *
 * This replaced a decimal product of the burn and each coin's share, which promised 0.00000019
 * mUSDC and 0.00000017 mUSDT for a burn of 0.0000005 DFiUSD on the devnet; the chain paid 0 of
 * each.
 *
 * The v1 BackingPool divides by its total reserves (the figure passed here on v1) and scales the
 * burn up by a migration rate that is one outside a migration and only ever above one during it,
 * so on v1 this is what the burn pays out at least.
 *
 * Plain version: burning hands you a slice of each coin, minus the fee, and the contract cuts each
 * slice down to a whole number of that coin's smallest units. This does exactly the same whole
 * number sums, so the screen shows what really arrives, including a zero when your slice of a coin
 * is too small to pay.
 */
export const burnPayout = ({
  burnAmount,
  burnFeeQ96,
  assets,
  availableReservesScaled,
  decimalScale,
}: {
  burnAmount: bigint;
  burnFeeQ96: bigint;
  assets: readonly BurnAssetReserve[];
  availableReservesScaled: bigint;
  decimalScale: number;
}): BurnPayout => {
  const fee = (burnAmount * burnFeeQ96) >> FIXED_POINT_SHIFT;
  const trueBurnAmount = burnAmount - fee;

  const payouts = assets.map(({ assetAddress, symbol, decimals, specificReservesScaled }) => {
    const currentAllocation =
      (specificReservesScaled << FIXED_POINT_SHIFT) / availableReservesScaled;
    const targetWithdrawalScaled = (currentAllocation * trueBurnAmount) >> FIXED_POINT_SHIFT;
    const amount = scaleDecimals(targetWithdrawalScaled, decimalScale, decimals);
    return {
      assetAddress,
      symbol,
      decimals,
      amount,
      isLostToRounding: amount === 0n && targetWithdrawalScaled > 0n,
    };
  });

  return {
    burnAmount,
    burnFeeQ96,
    fee,
    payouts,
    paysNothing: burnAmount > 0n && payouts.every(({ amount }) => amount === 0n),
  };
};

/**
 * The exact payout for a typed burn amount, read against the reserve manager's own basket, ledger, fee and decimal
 * scale. The basket is `getCurrentAssetParams`, the list `burn` loops over (`useReserveAssets`); the ledger, the
 * reserves it is divided by, the fee and the scale are read in one call, so the shares are from one block and add up.
 * Undefined until all of them read, and while the reserve manager holds nothing, where `burn` reverts NoReserves.
 */
export function useBurnPayout({ amount }: { amount: string }) {
  const { reserveAssets } = useReserveAssets();

  /*
   * One mixed list of reads, typed loosely because wagmi cannot infer a list that mixes fixed reads with a spread of
   * per-asset ones; every result is narrowed below by its position.
   */
  const burnReads: readonly ContractFunctionParameters[] = [
    { address: RESERVE_MANAGER_ADDRESS, abi: reserveManagerAbi, functionName: 'getBurnFeeQ96' },
    { address: RESERVE_MANAGER_ADDRESS, abi: reserveManagerAbi, functionName: 'DECIMAL_SCALE' },
    {
      address: RESERVE_MANAGER_ADDRESS,
      abi: reserveManagerAbi,
      // v1 has no draw, so everything it holds is available and it divides by its total.
      functionName: RESERVE_MANAGER_IS_V2 ? 'getAvailableReservesScaled' : 'getTotalReservesScaled',
    },
    ...(reserveAssets ?? []).map((asset) => ({
      address: RESERVE_MANAGER_ADDRESS,
      abi: reserveManagerAbi,
      functionName: 'getSpecificReservesScaled',
      args: [asset.address],
    })),
  ];

  const query = useReadContracts({
    contracts: burnReads,
    query: {
      enabled: reserveAssets != null && reserveAssets.length > 0,
      refetchInterval: 10_000,
      staleTime: 10_000,
    },
  });

  const burnAmount = parseIndexTokenAmount(amount);
  const reads = query.data;

  const payout = useMemo(() => {
    if (burnAmount == null || reserveAssets == null || reads == null) return undefined;
    if (reads.length !== reserveAssets.length + 3) return undefined;
    if (reads.some((read) => read.status !== 'success')) return undefined;
    const [feeRead, scaleRead, availableRead, ...specificReads] = reads;
    const availableReservesScaled = availableRead.result as bigint;
    if (availableReservesScaled === 0n) return undefined;
    return burnPayout({
      burnAmount,
      burnFeeQ96: feeRead.result as bigint,
      decimalScale: Number(scaleRead.result),
      availableReservesScaled,
      assets: reserveAssets.map((asset, index) => ({
        assetAddress: asset.address,
        symbol: asset.symbol,
        decimals: asset.decimals,
        specificReservesScaled: specificReads[index].result as bigint,
      })),
    });
  }, [burnAmount, reserveAssets, reads]);

  return { payout, isLoading: query.isLoading };
}
