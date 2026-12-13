// Ported unchanged from v2-interface (src/lib/miscVaults/usdPrimeSteps.ts).
import { type Address, erc20Abi } from 'viem';

import { usdPrimeDepositScreenerAbi } from '@/abi/usdPrimeDepositScreener';
import { usdPrimeVaultAbi } from '@/abi/usdPrimeVault';
import { usdPrimeWithdrawalScreenerAbi } from '@/abi/usdPrimeWithdrawalScreener';

import { stepOf, type VaultStepContext } from './steps';
import type { UsdPrimeRequest } from './usdPrime';

/**
 * The USD Prime page's wallet actions, as steps of the app's one transaction flow, built the same
 * way as every other vault step (`stepOf`): simulated from the sender right before the wallet is
 * asked, followed until it confirms, then every vault read refreshed.
 *
 * A whitelisted wallet requests at the core vault; any other wallet at a screening contract,
 * which takes the USDC (deposit) or the shares (withdrawal) at once and so needs an exact
 * approval first. Claims always go to the core vault.
 *
 * Plain version: each USD Prime button becomes one or two wallet requests, sent to the vault or
 * to the checking contract depending on whether the wallet is already approved by DiversiFi.
 */

/** An exact approval of `amount` of `token` to `spender`, for one request to spend. */
export const usdPrimeApprovalStep = (
  context: VaultStepContext,
  token: Address,
  spender: Address,
  amount: bigint,
  tokenSymbol: string,
  /** How the messages that follow the transaction name it, where the token's code is not to be shown. */
  description = `your ${tokenSymbol} approval`
) =>
  stepOf({
    type: 'approve',
    call: { address: token, abi: erc20Abi, functionName: 'approve', args: [spender, amount] },
    client: context.client,
    account: context.account,
    description,
    succeeded: `${tokenSymbol} approved for your ${context.shareSymbol} request`,
  });

/** `requestDeposit(assets, controller, owner, maxFee)` at the vault or the deposit screener. */
export const usdPrimeRequestDepositStep = (
  context: VaultStepContext,
  target: Address,
  screened: boolean,
  assets: bigint,
  maxFee: bigint
) =>
  stepOf({
    type: 'request-deposit',
    call: {
      address: target,
      abi: screened ? usdPrimeDepositScreenerAbi : usdPrimeVaultAbi,
      functionName: 'requestDeposit',
      args: [assets, context.account, context.account, maxFee],
    },
    client: context.client,
    account: context.account,
    description: `your ${context.shareSymbol} deposit request`,
    succeeded: screened
      ? `Deposit requested; it waits to be checked`
      : `Deposit requested at ${context.shareSymbol}`,
  });

/** `requestRedeem(shares, controller, owner, maxFee)` at the vault or the withdrawal screener. */
export const usdPrimeRequestRedeemStep = (
  context: VaultStepContext,
  target: Address,
  screened: boolean,
  shares: bigint,
  maxFee: bigint
) =>
  stepOf({
    type: 'request-redeem',
    call: {
      address: target,
      abi: screened ? usdPrimeWithdrawalScreenerAbi : usdPrimeVaultAbi,
      functionName: 'requestRedeem',
      args: [shares, context.account, context.account, maxFee],
    },
    client: context.client,
    account: context.account,
    description: 'your withdrawal request',
    succeeded: screened
      ? `Withdrawal requested; it waits to be checked`
      : `Withdrawal requested at ${context.shareSymbol}`,
  });

const placeAddress = (
  request: UsdPrimeRequest,
  vault: Address,
  depositScreener: Address,
  withdrawalScreener: Address
) =>
  request.place === 'vault'
    ? vault
    : request.place === 'deposit-screener'
      ? depositScreener
      : withdrawalScreener;

const placeAbi = (request: UsdPrimeRequest) =>
  request.place === 'vault'
    ? usdPrimeVaultAbi
    : request.place === 'deposit-screener'
      ? usdPrimeDepositScreenerAbi
      : usdPrimeWithdrawalScreenerAbi;

/** Cancels a request where it waits: the vault's or a screener's `cancel...Request(id)`. */
export const usdPrimeCancelStep = (
  context: VaultStepContext,
  request: UsdPrimeRequest,
  depositScreener: Address,
  withdrawalScreener: Address
) =>
  stepOf({
    type: request.direction === 'deposit' ? 'cancel-deposit' : 'cancel-redeem',
    call: {
      address: placeAddress(request, context.vault, depositScreener, withdrawalScreener),
      abi: placeAbi(request),
      functionName:
        request.direction === 'deposit' ? 'cancelDepositRequest' : 'cancelRedeemRequest',
      args: [request.id],
    },
    client: context.client,
    account: context.account,
    description: `cancelling your ${context.shareSymbol} ${request.direction} request`,
    succeeded: `Cancelled your ${request.direction} request`,
  });

/**
 * Sends a request held aside while its wallet was frozen back to the end of its queue, once the
 * wallet is no longer frozen: the vault's `requeue(queue, id)`, or a screener's `requeue(id)`.
 */
export const usdPrimeRequeueStep = (
  context: VaultStepContext,
  request: UsdPrimeRequest,
  depositScreener: Address,
  withdrawalScreener: Address
) =>
  stepOf({
    type: 'requeue',
    call: {
      address: placeAddress(request, context.vault, depositScreener, withdrawalScreener),
      abi: placeAbi(request),
      functionName: 'requeue',
      args:
        request.place === 'vault'
          ? [request.direction === 'deposit' ? 0 : 1, request.id]
          : [request.id],
    },
    client: context.client,
    account: context.account,
    description: `sending your ${request.direction} request back to the queue`,
    succeeded: `Your ${request.direction} request is back in the queue`,
  });

/** Claims settled deposits as shares at the vault: ERC-7540 `deposit(assets, receiver, controller)`. */
export const usdPrimeClaimSharesStep = (context: VaultStepContext, assets: bigint) =>
  stepOf({
    type: 'claim-deposit',
    call: {
      address: context.vault,
      abi: usdPrimeVaultAbi,
      functionName: 'deposit',
      args: [assets, context.account, context.account],
    },
    client: context.client,
    account: context.account,
    description: `your ${context.shareSymbol} share claim`,
    succeeded: `Claimed ${context.shareSymbol} shares`,
  });

/** Claims settled withdrawals as USDC at the vault: ERC-7540 `redeem(shares, receiver, controller)`. */
export const usdPrimeClaimAssetsStep = (context: VaultStepContext, shares: bigint) =>
  stepOf({
    type: 'claim-redeem',
    call: {
      address: context.vault,
      abi: usdPrimeVaultAbi,
      functionName: 'redeem',
      args: [shares, context.account, context.account],
    },
    client: context.client,
    account: context.account,
    description: `your ${context.assetSymbol} claim`,
    succeeded: `Claimed ${context.assetSymbol} from ${context.shareSymbol}`,
  });

/** Pulls USDC from returned deposits whose direct transfer failed, from the vault. */
export const usdPrimeClaimReturnedStep = (context: VaultStepContext) =>
  stepOf({
    type: 'claim-returned',
    call: {
      address: context.vault,
      abi: usdPrimeVaultAbi,
      functionName: 'claimReturnedAssets',
      args: [context.account],
    },
    client: context.client,
    account: context.account,
    description: `your returned ${context.assetSymbol}`,
    succeeded: `Collected your returned ${context.assetSymbol}`,
  });

/** Pulls USDC from rejected or returned screened deposits, from the deposit screener. */
export const usdPrimeClaimRefundStep = (context: VaultStepContext, depositScreener: Address) =>
  stepOf({
    type: 'claim-returned',
    call: {
      address: depositScreener,
      abi: usdPrimeDepositScreenerAbi,
      functionName: 'claimRefund',
      args: [context.account],
    },
    client: context.client,
    account: context.account,
    description: `your refunded ${context.assetSymbol}`,
    succeeded: `Collected your refunded ${context.assetSymbol}`,
  });
