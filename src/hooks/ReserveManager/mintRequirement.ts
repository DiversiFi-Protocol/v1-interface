import { useMemo } from 'react';

import type { BigNumber } from 'bignumber.js';
import { type Address, formatUnits, parseUnits } from 'viem';
import { useReadContracts } from 'wagmi';

import { reserveManagerAbi } from '@/abi/reserveManager';
import { RESERVE_MANAGER_ADDRESS, RESERVE_MANAGER_IS_V2 } from '@/constants/contracts';
import { BACKED_TOKEN } from '@/constants/tokens';

import { hasReadFailed } from '@/hooks/steadyRead';

import { MustBigNumber } from '@/lib/numbers';

import { MINT_BURN_READS_SCOPE } from './mintBurnLimits';
import { useReserveAssets } from './useReserveAssets';

/** Bits in the reserve manager's 96.96 fixed point, which fees are stored in. */
const FIXED_POINT_SHIFT = 96n;
/** Shifts a 0.88 allocation into 96.96: `ReserveMath.ALLOCATION_SHIFT`. */
const ALLOCATION_SHIFT = 8n;
/** One, in 96.96 fixed point. */
const ONE_Q96 = 1n << FIXED_POINT_SHIFT;

export type TargetAssetParams = {
  assetAddress: Address;
  /** The asset's share of the basket in 0.88 fixed point; the list sums to `type(uint88).max`. */
  targetAllocationQ88: bigint;
  decimals: number;
};

/** What the reserve manager works a mint out from. */
export type MintTerms = {
  compoundingMintFeeQ96: bigint;
  targetAssetParams: readonly TargetAssetParams[];
  decimalScale: number;
};

export type MintDeposit = {
  assetAddress: Address;
  decimals: number;
  /** Exactly what `mint` transfers from the wallet, in the asset's own units. */
  amount: bigint;
};

export type MintRequirement = {
  mintAmount: bigint;
  deposits: MintDeposit[];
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
}: MintTerms & { mintAmount: bigint }): MintRequirement => {
  const fee = (mintAmount * compoundingMintFeeQ96) >> FIXED_POINT_SHIFT;
  const trueMintAmount = mintAmount + fee;

  const deposits = targetAssetParams.map(({ assetAddress, targetAllocationQ88, decimals }) => {
    const targetDepositScaled =
      ((targetAllocationQ88 << ALLOCATION_SHIFT) * trueMintAmount) >> FIXED_POINT_SHIFT;
    const amount = scaleDecimalsUp(targetDepositScaled + 1n, decimalScale, decimals);
    return { assetAddress, decimals, amount };
  });

  return { mintAmount, deposits };
};

/**
 * The most index tokens `balances` can mint, in each asset's own units by lowercased address: `mintRequirement` solved
 * backwards with the same rounding, so they cover this amount in every asset and never one unit more. Undefined while
 * the balance of an asset the mint pulls is unread.
 *
 * `x >> 96` is below a whole `n` exactly when `x < n << 96`, so each rounded step of the forward sums is one strict
 * inequality, and `((n << 96) - 1) / factor` is the largest whole number that keeps it.
 *
 * Plain version: this starts from the coins you have and works out the biggest mint they pay for, with the fee counted.
 */
export const mostMintable = ({
  balances,
  compoundingMintFeeQ96,
  targetAssetParams,
  decimalScale,
}: MintTerms & { balances: ReadonlyMap<string, bigint> }): bigint | undefined => {
  let most: bigint | undefined;
  for (const { assetAddress, targetAllocationQ88, decimals } of targetAssetParams) {
    const balance = balances.get(assetAddress.toLowerCase());
    if (balance == null) return undefined;
    const balanceScaled = scaleDecimals(balance, decimals, decimalScale);
    const trueMintAmount =
      ((balanceScaled << FIXED_POINT_SHIFT) - 1n) / (targetAllocationQ88 << ALLOCATION_SHIFT);
    const mintAmount =
      (((trueMintAmount + 1n) << FIXED_POINT_SHIFT) - 1n) / (ONE_Q96 + compoundingMintFeeQ96);
    if (most == null || mintAmount < most) most = mintAmount;
  }
  return most;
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
 * The reserve manager's own target list, fee and decimal scale. The target list is `getTargetAssetParams`, the list
 * `mint` loops over. Undefined until all three read, and never read off v2: a requirement or a limit built on a fee or
 * scale that did not read is a wrong number with nothing to say so, and approvals are sized from it.
 */
function useMintTerms(): { terms: MintTerms | undefined; isError: boolean } {
  const query = useReadContracts({
    scopeKey: MINT_BURN_READS_SCOPE,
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

  const { data } = query;
  const terms = useMemo(() => {
    const [paramsRead, feeRead, scaleRead] = data ?? [];
    if (
      paramsRead?.status !== 'success' ||
      feeRead?.status !== 'success' ||
      scaleRead?.status !== 'success'
    ) {
      return undefined;
    }
    return {
      targetAssetParams: paramsRead.result as readonly TargetAssetParams[],
      compoundingMintFeeQ96: feeRead.result as bigint,
      decimalScale: Number(scaleRead.result),
    };
  }, [data]);

  return { terms, isError: hasReadFailed(query) || (data != null && terms == null) };
}

/**
 * The exact mint requirement for a typed amount. Undefined until the terms read, for an amount that is not one, and
 * while the basket the page lists, a read of its own, lacks a coin the mint takes: the person would not be shown it.
 */
export function useMintRequirement({ amount }: { amount: string }) {
  const { terms, isError } = useMintTerms();
  const { reserveAssets } = useReserveAssets();
  const mintAmount = parseMintAmount(amount);

  const requirement = useMemo(() => {
    if (mintAmount == null || terms == null) return undefined;
    const listed = new Set(reserveAssets?.map(({ address }) => address.toLowerCase()));
    if (terms.targetAssetParams.some((coin) => !listed.has(coin.assetAddress.toLowerCase()))) {
      return undefined;
    }
    return mintRequirement({ mintAmount, ...terms });
  }, [mintAmount, terms, reserveAssets]);

  return { requirement, isError };
}

/**
 * The most a wallet with these balances can mint (`mostMintable`), exact. Undefined off v2, and while the terms or a
 * balance it depends on is unread. `balances` is `useAssetBalances`', where '' is a failed read.
 */
export function useMintLimit({
  balances,
}: {
  balances: readonly { address: Address; balance: string; decimals: number }[] | undefined;
}): BigNumber | undefined {
  const { terms } = useMintTerms();
  return useMemo(() => {
    if (terms == null) return undefined;
    const read = (balances ?? []).filter(({ balance }) => balance !== '');
    const most = mostMintable({
      ...terms,
      balances: new Map(
        read.map(({ address, balance, decimals }) => [
          address.toLowerCase(),
          parseUnits(balance, decimals),
        ])
      ),
    });
    return most == null ? undefined : MustBigNumber(formatUnits(most, BACKED_TOKEN.decimals));
  }, [balances, terms]);
}
