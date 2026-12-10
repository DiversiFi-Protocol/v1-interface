// Ported from v2-interface (src/hooks/MiscVaults/waitingPosition.ts).
import type { VaultKind } from '@/constants/vaults';

import type { VaultRequests } from './useVaults';

/**
 * What the wallet has waiting at a vault: still its own, but in a request rather than in its wallet, so the card
 * counts it in the position instead of leaving it out.
 *
 * - At a request-and-claim vault (`erc7540`, `usd-prime`): shares waiting to settle as a withdrawal (worth
 *   `...InAssets` at today's price, an estimate, since the vault settles at the price of that moment), the asset
 *   waiting to settle as a deposit, what is ready to claim on each side, and, at USD Prime, USDC handed back that is
 *   still to collect.
 * - At a queued-withdrawal vault: the open withdrawals, each fixed in the asset when it was made.
 *
 * `inAssets` is all of it in the vault's asset, undefined where a settled request cannot be claimed in full, so no
 * total is known. Null where nothing is waiting, the kind has no requests, or the requests have not read.
 * `mayLeaveSomeOut` says the requests did not read, or read only in part, so a request may not be counted.
 *
 * Plain version: money you asked to take out or put in that has not finished yet still belongs to you, so this adds
 * it up for the card.
 */
export type WaitingRequestsPosition = {
  kind: 'requests';
  settledDepositAssets: bigint;
  settledRedeemShares: bigint;
  depositClaimLimited: boolean;
  redeemClaimLimited: boolean;
  pendingRedeemShares: bigint;
  pendingRedeemSharesInAssets: bigint;
  claimableRedeemAssets: bigint;
  pendingDepositAssets: bigint;
  claimableDepositShares: bigint;
  claimableDepositSharesInAssets: bigint;
  /** USD Prime only: USDC handed back to the wallet (a returned or rejected deposit) that it still has to collect. */
  returnedAssets: bigint;
  inAssets: bigint | undefined;
};

export type WaitingPosition =
  | WaitingRequestsPosition
  | { kind: 'queued-withdrawal'; count: number; readyCount: number; inAssets: bigint };

export function waitingPosition(
  kind: VaultKind,
  data: VaultRequests | undefined
): {
  waiting: WaitingPosition | null;
  mayLeaveSomeOut: boolean;
} {
  if (data == null) return { waiting: null, mayLeaveSomeOut: kind !== 'erc4626' };

  if (data.kind === 'queued-withdrawal') {
    const { open, complete } = data.withdrawals;
    if (open.length === 0) return { waiting: null, mayLeaveSomeOut: !complete };
    return {
      waiting: {
        kind: 'queued-withdrawal',
        count: open.length,
        readyCount: open.filter((withdrawal) => withdrawal.isClaimable).length,
        inAssets: open.reduce((total, withdrawal) => total + withdrawal.assets, 0n),
      },
      mayLeaveSomeOut: !complete,
    };
  }

  if (data.kind === 'usd-prime') {
    const wallet = data.usdPrime.wallet;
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
        kind: 'requests',
        settledDepositAssets: wallet.claimableDepositAssets,
        settledRedeemShares: wallet.claimableRedeemShares,
        depositClaimLimited: false,
        redeemClaimLimited: false,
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

  const { requests } = data;
  const nothingWaiting =
    requests.settledDepositAssets === 0n &&
    requests.settledRedeemShares === 0n &&
    requests.pendingRedeemShares === 0n &&
    requests.claimableRedeemShares === 0n &&
    requests.pendingDepositAssets === 0n &&
    requests.claimableDepositAssets === 0n;
  if (nothingWaiting) return { waiting: null, mayLeaveSomeOut: !requests.complete };
  return {
    waiting: {
      kind: 'requests',
      settledDepositAssets: requests.settledDepositAssets,
      settledRedeemShares: requests.settledRedeemShares,
      depositClaimLimited: requests.depositClaimLimited,
      redeemClaimLimited: requests.redeemClaimLimited,
      pendingRedeemShares: requests.pendingRedeemShares,
      pendingRedeemSharesInAssets: requests.pendingRedeemSharesInAssets,
      claimableRedeemAssets: requests.claimableRedeemAssets,
      pendingDepositAssets: requests.pendingDepositAssets,
      claimableDepositShares: requests.claimableDepositShares,
      claimableDepositSharesInAssets: requests.claimableDepositSharesInAssets,
      returnedAssets: 0n,
      inAssets:
        requests.depositClaimLimited || requests.redeemClaimLimited
          ? undefined
          : requests.pendingRedeemSharesInAssets +
            requests.claimableRedeemAssets +
            requests.pendingDepositAssets +
            requests.claimableDepositSharesInAssets,
    },
    mayLeaveSomeOut: !requests.complete,
  };
}
