import { type Address, erc20Abi, type Hex, parseUnits } from 'viem';

import { usdPrimeLensAbi } from '../src/abi/usdPrimeLens';
import { usdPrimeVaultAbi } from '../src/abi/usdPrimeVault';
import { ACCOUNTS, publicClient, sendAs, testClient, USD_PRIME } from './chain';

/**
 * What the USD Prime specs do to their chain: the operator's side, a saver's money put in, and the pool invested the
 * way the devnet's operator invests it.
 */
const vault = USD_PRIME.vault;

export const usdc = (whole: string) => parseUnits(whole, 6);
export const asOperator = (call: Parameters<typeof sendAs>[1]) => sendAs(ACCOUNTS.operator, call);
export const settleDeposits = () =>
  asOperator({
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'settleDeposits',
    args: [10n],
  });
export const settleRedemptions = () =>
  asOperator({
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'settleRedemptions',
    args: [10n],
  });
export const setWhitelisted = (account: Address, whitelisted: boolean) =>
  asOperator({
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'setWhitelisted',
    args: [account, whitelisted],
  });

/** Gives `holder` vault shares worth about `whole` USDC, through the vault's own request, settlement and claim. */
export const giveShares = async (holder: Address, whole: string) => {
  const wasWhitelisted = holder === ACCOUNTS.whitelistedDepositor;
  if (!wasWhitelisted) await setWhitelisted(holder, true);
  await sendAs(holder, {
    address: USD_PRIME.usdc,
    abi: erc20Abi,
    functionName: 'approve',
    args: [vault, usdc(whole)],
  });
  await sendAs(holder, {
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'requestDeposit',
    args: [usdc(whole), holder, holder, usdc('10')],
  });
  await settleDeposits();
  const claimable = await publicClient.readContract({
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'maxDeposit',
    args: [holder],
  });
  await sendAs(holder, {
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'deposit',
    args: [claimable, holder, holder],
  });
  if (!wasWhitelisted) await setWhitelisted(holder, false);
};

export const lensInvestments = () =>
  publicClient.readContract({
    address: USD_PRIME.lens,
    abi: usdPrimeLensAbi,
    functionName: 'investments',
  });

/** A lens rate as the page states it: yearly growth compounded each second, e^apr - 1. */
export const asYearlyRate = (aprWad: bigint) =>
  `${((Math.exp(Number(aprWad) / 1e18) - 1) * 100).toFixed(2)}% a year`;

/** Sets the vault's fees as its timelock, keeping the deploy's flat fees. */
export const setFees = async ({ depositFeeWad = 0n, performanceFeeWad = 0n }) => {
  await testClient.impersonateAccount({ address: USD_PRIME.timelock });
  await testClient.setBalance({ address: USD_PRIME.timelock, value: parseUnits('1', 18) });
  await sendAs(USD_PRIME.timelock, {
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'setFees',
    args: [
      {
        depositFeeWad,
        withdrawalFeeWad: 0n,
        flatDepositFee: usdc('1'),
        flatWithdrawalFee: usdc('1'),
        performanceFeeWad,
        feeRecipient: USD_PRIME.feeRecipient,
      },
    ],
  });
};

/** Puts money in the pool, part of it in Aave and part lent to the devnet's borrower, with a performance fee. */
export const investPool = async () => {
  await giveShares(ACCOUNTS.whitelistedDepositor, '1000');
  // A 10% performance fee, so the rates before and after it differ.
  await setFees({ performanceFeeWad: parseUnits('0.1', 18) });
  await asOperator({
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'supplyToVenue',
    args: [usdc('400')],
  });
  await sendAs(USD_PRIME.borrowerDrawer, {
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'requestDraw',
    args: [USD_PRIME.borrowerId, usdc('500')],
  });
  const [head] = await publicClient.readContract({
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'drawQueue',
  });
  await asOperator({
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'approveDraw',
    args: [head],
  });
};

/**
 * Runtime code for a venue whose `balance()` answers `balance` and whose every other call reverts, so the lens can
 * read what it holds but not its rate.
 */
export const venueWithNoRate = (balance: bigint): Hex =>
  `0x5f3560e01c63b69ef8a814601157${'5f5ffd'}5b7f${balance.toString(16).padStart(64, '0')}5f5260205ff3`;
/** Runtime code that reverts every call, as a venue does when neither its balance nor its rate can be read. */
export const VENUE_THAT_REVERTS: Hex = '0x5f5ffd';
