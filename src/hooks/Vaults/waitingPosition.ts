// Ported from v2-interface (src/hooks/MiscVaults/waitingPosition.ts), the USD Prime branch only.
import type { VaultRequests } from './useVaults';

/**
 * What the wallet has waiting at a USD Prime vault: still its own, but in a request rather than in its wallet, so the
 * card counts it in the position instead of leaving it out. Shares waiting to settle as a withdrawal (worth
 * `...InAssets` at today's price, an estimate, since the vault settles at the price of that moment), USDC waiting to
 * settle as a deposit, what is ready to claim on each side, and USDC handed back that is still to collect.
 *
 * `inAssets` is all of it in the vault's asset. Null where nothing is waiting or the requests have not read.
 * `mayLeaveSomeOut` says the requests did not read, or the wallet has more requests than are read.
 *
 * Plain version: money you asked to take out or put in that has not finished yet still belongs to you, so this adds
 * it up for the card.
 */
export type WaitingPosition = {
  pendingRedeemShares: bigint;
  pendingRedeemSharesInAssets: bigint;
  claimableRedeemAssets: bigint;
  pendingDepositAssets: bigint;
  claimableDepositShares: bigint;
  claimableDepositSharesInAssets: bigint;
  /** USDC handed back to the wallet (a returned or rejected deposit) that it still has to collect. */
  returnedAssets: bigint;
  inAssets: bigint;
};

export function waitingPosition(data: VaultRequests | undefined): {
  waiting: WaitingPosition | null;
  mayLeaveSomeOut: boolean;
} {
  const wallet = data?.usdPrime.wallet;
  if (wallet == null) return { waiting: null, mayLeaveSomeOut: true };
  const returnedAssets = wallet.returnedAssets + wallet.refundable;
  const nothingWaiting =
    wallet.pendingDepositAssets === 0n &&
    wallet.pendingRedeemShares === 0n &&
    wallet.claimableDepositShares === 0n &&
    wallet.claimableRedeemAssets === 0n &&
    returnedAssets === 0n;
  if (nothingWaiting) return { waiting: null, mayLeaveSomeOut: !wallet.complete };
  return {
    waiting: {
      pendingRedeemShares: wallet.pendingRedeemShares,
      pendingRedeemSharesInAssets: wallet.pendingRedeemSharesInAssets,
      claimableRedeemAssets: wallet.claimableRedeemAssets,
      pendingDepositAssets: wallet.pendingDepositAssets,
      claimableDepositShares: wallet.claimableDepositShares,
      claimableDepositSharesInAssets: wallet.claimableDepositSharesInAssets,
      returnedAssets,
      inAssets:
        wallet.pendingRedeemSharesInAssets +
        wallet.claimableRedeemAssets +
        wallet.pendingDepositAssets +
        wallet.claimableDepositSharesInAssets +
        returnedAssets,
    },
    mayLeaveSomeOut: !wallet.complete,
  };
}
