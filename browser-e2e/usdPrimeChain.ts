import type { Page, Route } from '@playwright/test';
import {
  type Address,
  erc20Abi,
  type Hex,
  parseUnits,
  stringToHex,
  toFunctionSelector,
} from 'viem';

import { usdPrimeLensAbi } from '../src/abi/usdPrimeLens';
import { usdPrimeVaultAbi } from '../src/abi/usdPrimeVault';
import { ACCOUNTS, publicClient, RPC_URL, sendAs, testClient, USD_PRIME } from './chain';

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

/** Sends a call as the vault's timelock, its admin. */
const asTimelock = async (call: Parameters<typeof sendAs>[1]) => {
  await testClient.impersonateAccount({ address: USD_PRIME.timelock });
  await testClient.setBalance({ address: USD_PRIME.timelock, value: parseUnits('1', 18) });
  return sendAs(USD_PRIME.timelock, call);
};

/** Sets the vault's fees as its timelock, keeping the deploy's flat fees unless told otherwise. */
export const setFees = ({
  depositFeeWad = 0n,
  withdrawalFeeWad = 0n,
  flatDepositFee = usdc('1'),
  performanceFeeWad = 0n,
}) =>
  asTimelock({
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'setFees',
    args: [
      {
        depositFeeWad,
        withdrawalFeeWad,
        flatDepositFee,
        flatWithdrawalFee: usdc('1'),
        performanceFeeWad,
        feeRecipient: USD_PRIME.feeRecipient,
      },
    ],
  });

/** Sets the vault's smallest deposit request, in USDC units, and smallest withdrawal request, in share units. */
export const setRequestMinimums = (minimumDepositAssets: bigint, minimumRedeemShares: bigint) =>
  asTimelock({
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'setRequestMinimums',
    args: [minimumDepositAssets, minimumRedeemShares],
  });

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
  await lend(USD_PRIME.borrowerDrawer, USD_PRIME.borrowerId, '500');
};

/** The borrower's draw request, approved by the operator. */
const lend = async (drawer: Address, borrowerId: bigint, whole: string) => {
  await sendAs(drawer, {
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'requestDraw',
    args: [borrowerId, usdc(whole)],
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
 * Stands between the page and the chain for one read: `handle` answers the page's `eth_call` on `target` whose data
 * starts with `readData` (a selector matches that function with any arguments), and every other request reaches the
 * chain.
 */
export const onContractRead = async (
  page: Page,
  target: Address,
  readData: Hex,
  handle: (route: Route, requestId: number) => Promise<void>
) => {
  const rpcOrigin = new URL(RPC_URL).origin;
  await page.route(
    (url) => url.origin === rpcOrigin,
    async (route) => {
      const message = route.request().postDataJSON() as {
        id: number;
        method: string;
        params: { to?: string; data?: string }[];
      };
      const call = message.method === 'eth_call' ? message.params[0] : undefined;
      if (call?.to?.toLowerCase() !== target.toLowerCase() || !call.data?.startsWith(readData)) {
        return route.fallback();
      }
      await handle(route, message.id);
    }
  );
};

/** A second borrower, on terms of its own: more dearly than the devnet's borrower, for less. */
export const SECOND_BORROWER = 'ACME-TRADE-FINANCE';
export const SECOND_BORROWER_RATE_WAD = parseUnits('0.12', 18);
const SECOND_BORROWER_DRAWER = '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f';
const SECOND_BORROWER_RECEIVER = '0xa0Ee7A142d267C1f36714E4a8F75612F20a79720';

/** Lists the second borrower and lends it `whole` USDC, the way the devnet's seed script does. */
export const lendToSecondBorrower = async (whole: string) => {
  const terms = {
    drawer: SECOND_BORROWER_DRAWER,
    receiver: SECOND_BORROWER_RECEIVER,
    label: stringToHex(SECOND_BORROWER, { size: 32 }),
    rateWad: SECOND_BORROWER_RATE_WAD,
    penaltyRateWad: parseUnits('0.18', 18),
    lateFee: usdc('100'),
    drawLimit: usdc('1000'),
    noticePeriod: 14n * 86_400n,
  } as const;
  const borrowerId = await publicClient.readContract({
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'nextBorrowerId',
  });
  await sendAs(USD_PRIME.timelock, {
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'addBorrower',
    args: [terms],
  });
  await sendAs(SECOND_BORROWER_DRAWER, {
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'acceptBorrowerTerms',
    args: [borrowerId, terms],
  });
  await lend(SECOND_BORROWER_DRAWER, borrowerId, whole);
  return borrowerId;
};

const HOUR_SECONDS = 3_600n;

export const borrowerPositionOf = (borrowerId: bigint) =>
  publicClient.readContract({
    address: vault,
    abi: usdPrimeVaultAbi,
    functionName: 'borrowerPosition',
    args: [borrowerId],
  });

/**
 * Writes the share price down an hour before, at, and an hour after the start of a 30-day window that ends at the new
 * head, so only the price at its start gives the window's rate. Each lands in an hour of its own, since the indexer
 * samples the first block of each hour. Needs a borrower with more than 30 USDC counted.
 */
export const mineMonthWithPricesAroundItsStart = async () => {
  const latest = await publicClient.getBlock();
  const windowStart = (latest.timestamp / HOUR_SECONDS + 2n) * HOUR_SECONDS;
  const writeDownAt = async (timestamp: bigint) => {
    const { counted } = await borrowerPositionOf(USD_PRIME.borrowerId);
    await testClient.setNextBlockTimestamp({ timestamp });
    await sendAs(USD_PRIME.timelock, {
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'writeDown',
      args: [USD_PRIME.borrowerId, counted - usdc('10')],
    });
    return publicClient.getBlock();
  };
  await writeDownAt(windowStart - HOUR_SECONDS);
  const start = await writeDownAt(windowStart);
  await writeDownAt(windowStart + HOUR_SECONDS);
  await testClient.setNextBlockTimestamp({ timestamp: windowStart + 30n * 86_400n });
  await testClient.mine({ blocks: 1 });
  const head = await publicClient.getBlock();
  return { start, head };
};

/** Runtime code for a venue that answers `value` to the function with `selector` and reverts every other call. */
const venueAnsweringOnly = (selector: Hex, value: bigint): Hex =>
  `0x5f3560e01c63${selector.slice(2)}14601157${'5f5ffd'}5b7f${value.toString(16).padStart(64, '0')}5f5260205ff3`;
/** A venue the lens can read the holding of but not the rate. */
export const venueWithNoRate = (balance: bigint) =>
  venueAnsweringOnly(toFunctionSelector('balance()'), balance);
/** A venue the lens can read the rate of but not the holding. */
export const venueWithNoBalance = (supplyRateWad: bigint) =>
  venueAnsweringOnly(toFunctionSelector('supplyRate()'), supplyRateWad);
/** Runtime code that reverts every call, as a venue does when neither its balance nor its rate can be read. */
export const VENUE_THAT_REVERTS: Hex = '0x5f5ffd';
