import { type Address, erc20Abi } from 'viem';

import { erc7540VaultAbi } from '@/abi/erc7540Vault';
import { stakedRailAbi } from '@/abi/stakedRail';

import { stepOf, type VaultStepContext } from './steps';

/**
 * The wallet actions of the `erc4626`, `erc7540` and `queued-withdrawal` vault kinds, built the same way as every
 * other vault step (`stepOf`). Every call is a standard function of the kind's ABI; no step is written for a
 * particular vault. Ported from v2-interface's `lib/miscVaults/steps.ts`.
 *
 * Plain version: each button on one of these vaults becomes one or two wallet requests (an approval, then the action).
 */

/**
 * The asset approval a deposit or a deposit request needs: exactly this amount. These vaults are outside the protocol,
 * and the deposit spends all of it, so no approval outlives the deposit.
 */
export const approvalStep = (context: VaultStepContext, asset: Address, amount: bigint) =>
  stepOf({
    type: 'approve',
    call: { address: asset, abi: erc20Abi, functionName: 'approve', args: [context.vault, amount] },
    client: context.client,
    account: context.account,
    description: `your ${context.assetSymbol} approval`,
    succeeded: `${context.assetSymbol} approved for ${context.shareSymbol}`,
  });

/** Deposit at once: ERC-4626 `deposit(assets, receiver)`, or stRAIL's call of the same shape. */
export const depositStep = (context: VaultStepContext, assets: bigint) =>
  stepOf({
    type: 'deposit',
    call: {
      address: context.vault,
      abi: context.kind === 'queued-withdrawal' ? stakedRailAbi : erc7540VaultAbi,
      functionName: 'deposit',
      args: [assets, context.account],
    },
    client: context.client,
    account: context.account,
    description: `your ${context.shareSymbol} deposit`,
    succeeded: `Deposited into ${context.shareSymbol}`,
  });

/** Redeem at once, from the wallet's own shares to the wallet: ERC-4626 `redeem`. */
export const redeemStep = (context: VaultStepContext, shares: bigint) =>
  stepOf({
    type: 'redeem',
    call: {
      address: context.vault,
      abi: erc7540VaultAbi,
      functionName: 'redeem',
      args: [shares, context.account, context.account],
    },
    client: context.client,
    account: context.account,
    description: `your ${context.shareSymbol} withdrawal`,
    succeeded: `Withdrew from ${context.shareSymbol}`,
  });

/** Withdraw an exact amount of the asset at once: ERC-4626 `withdraw`, which burns what it costs when it lands. */
export const withdrawStep = (context: VaultStepContext, assets: bigint) =>
  stepOf({
    type: 'withdraw',
    call: {
      address: context.vault,
      abi: erc7540VaultAbi,
      functionName: 'withdraw',
      args: [assets, context.account, context.account],
    },
    client: context.client,
    account: context.account,
    description: `your ${context.shareSymbol} withdrawal`,
    succeeded: `Withdrew from ${context.shareSymbol}`,
  });

/** ERC-7540 `requestDeposit(assets, controller, owner)`, the wallet as both. */
export const requestDepositStep = (context: VaultStepContext, assets: bigint) =>
  stepOf({
    type: 'request-deposit',
    call: {
      address: context.vault,
      abi: erc7540VaultAbi,
      functionName: 'requestDeposit',
      args: [assets, context.account, context.account],
    },
    client: context.client,
    account: context.account,
    description: `your ${context.shareSymbol} deposit request`,
    succeeded: `Deposit requested at ${context.shareSymbol}`,
  });

/** ERC-7540 `requestRedeem(shares, controller, owner)`, the wallet as both. */
export const requestRedeemStep = (context: VaultStepContext, shares: bigint) =>
  stepOf({
    type: 'request-redeem',
    call: {
      address: context.vault,
      abi: erc7540VaultAbi,
      functionName: 'requestRedeem',
      args: [shares, context.account, context.account],
    },
    client: context.client,
    account: context.account,
    description: `your ${context.shareSymbol} withdrawal request`,
    succeeded: `Withdrawal requested at ${context.shareSymbol}`,
  });

/** ERC-7540's claim of settled deposits, `deposit(assets, receiver, controller)`, for all `maxDeposit` says is ready. */
export const claimDepositStep = (context: VaultStepContext, assets: bigint) =>
  stepOf({
    type: 'claim-deposit',
    call: {
      address: context.vault,
      abi: erc7540VaultAbi,
      functionName: 'deposit',
      args: [assets, context.account, context.account],
    },
    client: context.client,
    account: context.account,
    description: `your ${context.shareSymbol} share claim`,
    succeeded: `Claimed ${context.shareSymbol} shares`,
  });

/** ERC-7540's claim of settled redemptions, `redeem(shares, receiver, controller)`, for all `maxRedeem` says. */
export const claimRedeemStep = (context: VaultStepContext, shares: bigint) =>
  stepOf({
    type: 'claim-redeem',
    call: {
      address: context.vault,
      abi: erc7540VaultAbi,
      functionName: 'redeem',
      args: [shares, context.account, context.account],
    },
    client: context.client,
    account: context.account,
    description: `your ${context.assetSymbol} claim`,
    succeeded: `Claimed ${context.assetSymbol} from ${context.shareSymbol}`,
  });

/** stRAIL's `requestWithdrawal(shares, receiver)`, paying the wallet. */
export const requestWithdrawalStep = (context: VaultStepContext, shares: bigint) =>
  stepOf({
    type: 'request-withdrawal',
    call: {
      address: context.vault,
      abi: stakedRailAbi,
      functionName: 'requestWithdrawal',
      args: [shares, context.account],
    },
    client: context.client,
    account: context.account,
    description: `your ${context.shareSymbol} withdrawal request`,
    succeeded: `Withdrawal requested at ${context.shareSymbol}`,
  });

/** stRAIL's `claimWithdrawal(requestId)`, which pays the request's receiver. */
export const claimWithdrawalStep = (context: VaultStepContext, requestId: bigint) =>
  stepOf({
    type: 'claim-withdrawal',
    call: {
      address: context.vault,
      abi: stakedRailAbi,
      functionName: 'claimWithdrawal',
      args: [requestId],
    },
    client: context.client,
    account: context.account,
    description: `your ${context.assetSymbol} claim`,
    succeeded: `Claimed ${context.assetSymbol} from ${context.shareSymbol}`,
  });
