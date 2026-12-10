import type { Address } from 'viem';

import { BACKED_TOKEN, SUPPORTED_RESERVE_ASSETS } from '@/constants/tokens';

import type { VaultSnapshot } from '@/hooks/Vaults/useVaults';
import { waitingPosition } from '@/hooks/Vaults/waitingPosition';

import { describeRecordedLength, formatUnitsWithSymbol } from '@/lib/vaults/amounts';
import type { MeasuredRate } from '@/lib/vaults/history';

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

/** A measured rate as the card says it, with the window it was measured over. */
export const describeRate = (rate: MeasuredRate | undefined, isError: boolean) => {
  if (rate == null) {
    return isError
      ? {
          value: 'Could not measure',
          detail: 'The reads it is measured from did not land. It is tried again in a few minutes.',
        }
      : { value: 'Measuring…', detail: undefined };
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
  return {
    value: `${(rate.yearlyRate * 100).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}% a year`,
    detail: `One share’s growth over the last ${Math.round(rate.windowSeconds / DAY_SECONDS)} days, as a yearly rate.`,
  };
};

/**
 * The wallet's position in a vault, as the vault card and the Account page say it: the headline figure, one line per
 * part of it still waiting in a request, and a note when the newest requests read may leave some out. A request
 * still belongs to the holder, so it counts.
 */
export const describeWalletPosition = (vault: VaultSnapshot | undefined, isConnected: boolean) => {
  const { waiting, mayLeaveSomeOut } = waitingPosition(vault?.requests);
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
    : wallet == null || mayLeaveSomeOut
      ? 'Unavailable'
      : waiting != null
        ? `≈ ${inAsset(wallet.sharesInAssets + waiting.inAssets)}`
        : (heldShares ?? 'None');
  const waitingLines =
    waiting == null
      ? []
      : [
          heldShares != null && `In your wallet: ${heldShares}`,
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
        ].filter((line): line is string => typeof line === 'string');
  const leftOutNote =
    mayLeaveSomeOut && wallet != null
      ? 'Only your most recent requests are read, so this may leave some out.'
      : null;
  return { position, waitingLines, leftOutNote };
};
