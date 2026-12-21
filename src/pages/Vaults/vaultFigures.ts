import type { Address } from 'viem';

import { BACKED_TOKEN, SUPPORTED_RESERVE_ASSETS } from '@/constants/tokens';
import type { VaultKind } from '@/constants/vaults';

import type { VaultSnapshot } from '@/hooks/Vaults/useVaults';
import { waitingPosition } from '@/hooks/Vaults/waitingPosition';

import type { PastRate } from '@/lib/indexer/growth';
import {
  describeRecordedLength,
  formatChangePercent,
  formatUnitsWithSymbol,
  formatYearlyGrowth,
} from '@/lib/vaults/amounts';
import type { MeasuredRate } from '@/lib/vaults/history';
import type { ProjectedRate } from '@/lib/vaults/projectedRate';
import { type NotYearly, type ShareValueHistory, whyNotYearly } from '@/lib/vaults/shareValueMoves';
import { OPEN_STATUSES } from '@/lib/vaults/usdPrime';

/**
 * Whether the app has a real dollar price for a vault's asset: DFiUSD and the coins in its reserve basket, each at
 * exactly $1. Every other asset has no price here, so a vault holding it is shown in its own units only and never as
 * dollars. Ported from v2-interface's `useDollarPrice`.
 *
 * Plain version: the app shows a dollar figure only for the dollar coins it already works with.
 */
export const isDollarAsset = (asset: Address | undefined) => {
  if (asset == null) return false;
  const key = asset.toLowerCase();
  return (
    key === BACKED_TOKEN.address.toLowerCase() ||
    SUPPORTED_RESERVE_ASSETS.some(({ address }) => address.toLowerCase() === key)
  );
};

const DAY_SECONDS = 24 * 60 * 60;

/** The lens's projected rate as the Vault info bar says it, and the rate before the performance fee for its tip. */
export const describeProjectedRate = (rate: ProjectedRate | null | undefined) =>
  rate == null
    ? { value: rate === null ? 'Could not read' : 'Reading…', beforeFee: undefined }
    : {
        value: formatYearlyGrowth(rate.netYearlyRate),
        beforeFee: formatYearlyGrowth(rate.grossYearlyRate),
      };

/** The indexer's past rate in the shape a rate measured from the chain has, so both are said the same way. */
export const describePastRate = (rate: PastRate): MeasuredRate =>
  rate.status === 'unpriced'
    ? { status: 'no-history' }
    : rate.status === 'too-new'
      ? { status: 'too-new', historySeconds: rate.historySeconds, historyIsAtMost: false }
      : rate;

const WHY_NOT_YEARLY: Record<NotYearly, string> = {
  loss: 'it includes a one-time loss',
  repayment: 'it includes money paid back after a loss',
  fell: 'the share value fell',
  unchecked: 'it has not been checked for a one-time loss',
};

/**
 * A measured rate as the card says it, with the window it was measured over (`days`), which is longer than 30 days on a
 * chain with no block near the window's start. With `notYearly`, the same growth as a plain change over that window
 * (`isChange`): a year of it would repeat what happened once.
 */
export const describeRate = (
  rate: MeasuredRate | undefined,
  isError: boolean,
  notYearly?: NotYearly
): { value: string; detail?: string; days?: number; isChange?: boolean } => {
  if (rate == null) {
    return isError
      ? {
          value: 'Could not measure',
          detail: 'The reads it is measured from did not land. It is tried again in a few minutes.',
        }
      : { value: 'Measuring…' };
  }
  if (rate.status === 'no-history') {
    return { value: 'Not measurable here', detail: 'Not enough price history to measure a rate.' };
  }
  if (rate.status === 'too-new') {
    return {
      value: 'Not measurable yet',
      detail: `Its share price history is ${rate.historyIsAtMost ? 'at most ' : ''}${describeRecordedLength(rate.historySeconds)} long, and a rate is measured over at least 7 days.`,
    };
  }
  const days = Math.round(rate.windowSeconds / DAY_SECONDS);
  if (notYearly != null) {
    return {
      value: formatChangePercent(rate.growth),
      detail: `Over the last ${days} days. Not a yearly rate, because ${WHY_NOT_YEARLY[notYearly]}.`,
      days,
      isChange: true,
    };
  }
  return {
    value: formatYearlyGrowth(rate.yearlyRate),
    detail: `One share’s growth over the last ${days} days, as a yearly rate.`,
    days,
  };
};

/**
 * A USD Prime rate, measured or recorded, as a yearly rate only when nothing one-time is in it. It waits for `history`,
 * so a yearly rate never shows first and turns into a plain change a moment later.
 */
export const describeUsdPrimeRate = (
  rate: MeasuredRate | undefined,
  isError: boolean,
  history: ShareValueHistory | null | undefined
) =>
  rate?.status !== 'measured'
    ? describeRate(rate, isError)
    : history === undefined
      ? describeRate(undefined, false)
      : describeRate(rate, isError, whyNotYearly(rate, history));

/**
 * The wallet's position in a vault, as the vault card and the Account page say it: the headline figure, one line per
 * part of it still waiting in a request, and a note when the requests read may leave some out. A request still belongs
 * to the holder, so it counts.
 */
export const describeWalletPosition = (
  kind: VaultKind,
  vault: VaultSnapshot | undefined,
  isConnected: boolean
) => {
  const { waiting, mayLeaveSomeOut } = waitingPosition(kind, vault?.requests);
  const wallet = vault?.wallet;
  const inAsset = (units: bigint) =>
    formatUnitsWithSymbol(units, vault?.assetDecimals, vault?.assetSymbol);
  const inShares = (units: bigint) =>
    formatUnitsWithSymbol(units, vault?.shareDecimals, vault?.symbol);
  const heldShares =
    wallet == null || wallet.shares === 0n
      ? null
      : `${inShares(wallet.shares)} ≈ ${inAsset(wallet.sharesInAssets)}`;
  const position = !isConnected
    ? 'Connect a wallet'
    : wallet == null || mayLeaveSomeOut || (waiting != null && waiting.inAssets == null)
      ? 'Unavailable'
      : waiting?.inAssets != null
        ? `≈ ${inAsset(wallet.sharesInAssets + waiting.inAssets)}`
        : (heldShares ?? 'None');
  const waitingParts =
    waiting == null
      ? []
      : waiting.kind === 'queued-withdrawal'
        ? [
            `In ${waiting.count} withdrawal${waiting.count === 1 ? '' : 's'} waiting: ${inAsset(waiting.inAssets)}${waiting.readyCount > 0 ? `, ${waiting.readyCount} ready to claim` : ''}`,
          ]
        : [
            waiting.redeemClaimLimited &&
              `Settled withdrawal: ${inShares(waiting.settledRedeemShares)}, not claimable in full right now.`,
            waiting.depositClaimLimited &&
              `Settled deposit: ${inAsset(waiting.settledDepositAssets)}, not claimable in full right now.`,
            waiting.pendingRedeemShares > 0n &&
              `Withdrawal waiting to settle: ${inShares(waiting.pendingRedeemShares)} ≈ ${inAsset(waiting.pendingRedeemSharesInAssets)}`,
            waiting.claimableRedeemAssets > 0n &&
              `Withdrawal ready to claim: ${inAsset(waiting.claimableRedeemAssets)}`,
            waiting.pendingDepositAssets > 0n &&
              `Deposit waiting to settle: ${inAsset(waiting.pendingDepositAssets)}`,
            waiting.claimableDepositShares > 0n &&
              `Deposit ready to claim: ${inShares(waiting.claimableDepositShares)} ≈ ${inAsset(waiting.claimableDepositSharesInAssets)}`,
            waiting.returnedAssets > 0n &&
              `Returned to you, ready to collect: ${inAsset(waiting.returnedAssets)}`,
          ];
  const waitingLines =
    waiting == null
      ? []
      : [heldShares != null && `In your wallet: ${heldShares}`, ...waitingParts].filter(
          (line): line is string => typeof line === 'string'
        );
  // USD Prime reads a wallet's newest requests from the contracts; the other kinds find them in the vault's logs.
  const leftOutNote =
    !mayLeaveSomeOut || wallet == null
      ? null
      : kind === 'usd-prime'
        ? 'Only your most recent requests are read, so this may leave some out.'
        : 'Your requests here did not all read, so this may leave some out.';
  return { position, waitingLines, leftOutNote };
};

/**
 * Everything the wallet has at one vault in the vault's asset: the shares it holds at today's worth and everything in
 * its requests (`waitingPosition`), since a request still belongs to the holder. The one rule both the USD Prime
 * page's deposits figure and the Account total count with.
 *
 * - `leavesOut` says the figure is a lower bound: `requests-not-all-read` where USD Prime holds more requests of some
 *   kind than are read, `frozen-claims` while a USD Prime wallet is frozen with settled requests to claim, when the
 *   vault reads what they pay (`maxMint`, `maxWithdraw`) as nothing.
 * - Undefined until the wallet and its requests have read, and at a vault whose requests are found in its logs when
 *   they read only in part or a settled request cannot be claimed in full: no lower bound is known there, and the
 *   vault card reads Unavailable.
 *
 * Plain version: how much you have at one vault, counting money waiting in a request, and whether some of it may be
 * missing from the figure.
 */
export type VaultHolding = {
  inAssets: bigint;
  inRequests: bigint;
  leavesOut: 'requests-not-all-read' | 'frozen-claims' | null;
};

export const vaultHoldingInAssets = (
  kind: VaultKind,
  vault: VaultSnapshot | undefined
): VaultHolding | undefined => {
  const wallet = vault?.wallet;
  if (wallet == null) return undefined;
  const { waiting, mayLeaveSomeOut } = waitingPosition(kind, vault?.requests);
  if (kind === 'usd-prime') {
    const requests =
      vault?.requests?.kind === 'usd-prime' ? vault.requests.usdPrime.wallet : undefined;
    if (requests == null) return undefined;
    const inRequests = waiting?.inAssets ?? 0n;
    const heldForClaim =
      requests.isFrozen &&
      (requests.claimableDepositAssets > 0n || requests.claimableRedeemShares > 0n);
    return {
      inAssets: wallet.sharesInAssets + inRequests,
      inRequests,
      leavesOut: heldForClaim
        ? 'frozen-claims'
        : requests.complete
          ? null
          : 'requests-not-all-read',
    };
  }
  if (mayLeaveSomeOut || (waiting != null && waiting.inAssets == null)) return undefined;
  const inRequests = waiting?.inAssets ?? 0n;
  return { inAssets: wallet.sharesInAssets + inRequests, inRequests, leavesOut: null };
};

/**
 * Your deposits on the USD Prime page: `vaultHoldingInAssets` in USDC, so shares put in a withdrawal request still
 * count instead of reading 0.00. The detail says where it sits when any of it is in a request. "At least" when the
 * holding leaves some out, and the detail says so while the wallet is frozen with settled requests to claim.
 * Undefined until the wallet and its requests have read.
 */
export const describeUsdPrimeDeposits = (vault: VaultSnapshot) => {
  const holding = vaultHoldingInAssets('usd-prime', vault);
  const wallet = vault.wallet;
  const requests =
    vault.requests?.kind === 'usd-prime' ? vault.requests.usdPrime.wallet : undefined;
  if (holding == null || wallet == null || requests == null) return undefined;
  const { waiting } = waitingPosition('usd-prime', vault.requests);
  const inAsset = (units: bigint) =>
    formatUnitsWithSymbol(units, vault.assetDecimals, vault.assetSymbol);
  const { inRequests } = holding;
  const value = `${holding.leavesOut == null ? '' : 'At least '}${inAsset(holding.inAssets)}`;
  if (holding.leavesOut === 'frozen-claims') {
    return { value, detail: 'Leaves out what is ready to claim while this wallet is frozen' };
  }
  if (waiting?.kind !== 'requests' || inRequests === 0n) return { value, detail: null };
  const onlyOpenWithdrawals =
    waiting.pendingDepositAssets === 0n &&
    waiting.claimableRedeemAssets === 0n &&
    waiting.claimableDepositShares === 0n &&
    waiting.returnedAssets === 0n;
  const openWithdrawals = requests.requests.filter(
    (request) => request.direction === 'withdrawal' && OPEN_STATUSES.includes(request.status)
  ).length;
  const detail =
    wallet.shares > 0n
      ? `Includes ${inAsset(inRequests)} in your requests`
      : onlyOpenWithdrawals
        ? `In your withdrawal request${openWithdrawals === 1 ? '' : 's'}`
        : 'In your requests';
  return { value, detail };
};
