import {
  type Address,
  decodeFunctionData,
  erc20Abi,
  type Hex,
  isAddressEqual,
  type PublicClient,
} from 'viem';

import { timelockControllerAbi } from '@/abi/timelockController';
import { usdPrimeVaultAbi } from '@/abi/usdPrimeVault';

import { readWaitingCalls, type WaitingCall, type WaitingCalls } from './timelockQueue';
import { borrowerName } from './usdPrimeInvestments';
import type { UsdPrimePool } from './usdPrimePricing';

/**
 * What could lower the USD Prime share value next, read at one block from the vault and from the timelock that is its
 * admin: the loans whose repayment is late, the write-downs waiting in the timelock, and every other admin change
 * waiting there. It needs no lens, so a vault listed without one still warns its savers.
 *
 * Plain version: which borrowers are late, which losses have been announced, and what else is about to change.
 */

export type UsdPrimeBorrower = {
  borrowerId: bigint;
  name: string;
  /** What the share value still counts of this loan. */
  counted: bigint;
  /** Set while a repayment the vault asked for is past its deadline. */
  late?: {
    /** The earliest missed deadline. */
    since: bigint;
    /** What is unpaid of the payments asked for and missed, without late fees or penalty interest. */
    missed: bigint;
    /** Part of the loan is written off, which can be part of what is late. */
    writtenDown: boolean;
  };
};

export type LateBorrower = UsdPrimeBorrower & Required<Pick<UsdPrimeBorrower, 'late'>>;

/**
 * A loss waiting in the timelock: a write-down below what the vault counts now, or a loan closed with some counted.
 * While the loans do not read, every waiting write-down and closing is one, with `assets` null.
 */
export type ScheduledLoss = {
  borrowerId: bigint;
  borrowerName: string;
  /** What it would take today. A repayment before it runs, or earlier in the same operation, makes it less. */
  assets: bigint | null;
  readyAt: bigint;
  /** The loan is closed, and what the vault still counted of it goes with it. */
  closesLoan: boolean;
};

export type UsdPrimeOutlook = {
  chainTime: bigint;
  /** Null when the vault did not answer. */
  loans: { pool: UsdPrimePool; borrowers: UsdPrimeBorrower[] } | null;
  /** The timelock's waiting calls, each with the loss it books if it books one; null when they did not read. */
  schedule: {
    calls: { call: WaitingCall; loss: ScheduledLoss | null }[];
    complete: boolean;
    timelock: Address;
  } | null;
};

const bigintMin = (a: bigint, b: bigint) => (a < b ? a : b);
const bigintMax = (a: bigint, b: bigint) => (a > b ? a : b);

/**
 * What the share value would lose if the late payments never came and the rest of the loan did: they cost only what is
 * not written off already. `isAtMost` while that is not known, and `assets` is then the most it could be. It comes from
 * the vault's events, since what is owed beyond the counted part holds late fees too, charged under terms that may have
 * changed.
 */
export const lossIfNeverPaid = (
  { borrowerId, counted, late }: LateBorrower,
  /** What write-downs took off each loan, by borrower; undefined until the vault's events have read. */
  writtenOff: ReadonlyMap<bigint, bigint> | undefined
): { assets: bigint; isAtMost: boolean } => {
  const alreadyOff = late.writtenDown ? writtenOff?.get(borrowerId) : 0n;
  return {
    assets: bigintMin(bigintMax(late.missed - (alreadyOff ?? 0n), 0n), counted),
    isAtMost: alreadyOff == null,
  };
};

/** What the page has already read of the pool at the block the outlook is read at. */
type KnownPricing = Omit<UsdPrimePool, 'totalSupply' | 'highWaterMark'>;

async function readLoans({
  client,
  vault,
  shareToken,
  pricing,
  blockNumber,
  chainTime,
}: {
  client: PublicClient;
  vault: Address;
  shareToken: Address;
  pricing: KnownPricing;
  blockNumber: bigint;
  chainTime: bigint;
}) {
  const core = { address: vault, abi: usdPrimeVaultAbi, blockNumber } as const;
  const readBorrower = async (borrowerId: bigint): Promise<UsdPrimeBorrower> => {
    const [terms, position] = await Promise.all([
      client.readContract({ ...core, functionName: 'borrowerTerms', args: [borrowerId] }),
      client.readContract({ ...core, functionName: 'borrowerPosition', args: [borrowerId] }),
    ]);
    const { counted, anyCallLate, writtenDown } = position;
    const borrower = { borrowerId, name: borrowerName(borrowerId, terms.label), counted };
    if (!anyCallLate) return borrower;
    const calls = await client.readContract({
      ...core,
      functionName: 'borrowerCalls',
      args: [borrowerId],
    });
    const lateCalls = calls.filter(({ deadline }) => deadline <= chainTime);
    return {
      ...borrower,
      late: {
        since: lateCalls.map(({ deadline }) => deadline).reduce(bigintMin, chainTime),
        missed: lateCalls.reduce((sum, { amount, paid }) => sum + (amount - paid), 0n),
        writtenDown,
      },
    };
  };
  const [totalSupply, highWaterMark, borrowers] = await Promise.all([
    client.readContract({
      address: shareToken,
      abi: erc20Abi,
      functionName: 'totalSupply',
      blockNumber,
    }),
    client.readContract({ ...core, functionName: 'highWaterMark' }),
    client
      .readContract({ ...core, functionName: 'borrowerIds' })
      .then((borrowerIds) => Promise.all(borrowerIds.map(readBorrower))),
  ]);
  return { pool: { ...pricing, totalSupply, highWaterMark }, borrowers };
}

/** What a waiting call would leave counted on which loan, or undefined when it leaves every loan as it is. */
const countedAfterCall = (data: Hex) => {
  try {
    const { functionName, args } = decodeFunctionData({ abi: usdPrimeVaultAbi, data });
    if (functionName === 'writeDown') {
      return { borrowerId: args[0], counted: args[1], closesLoan: false };
    }
    if (functionName === 'closeBorrower') {
      return { borrowerId: args[0], counted: 0n, closesLoan: true };
    }
  } catch {
    // Not a function of the vault.
  }
  return undefined;
};

/** The waiting calls with the loss each would book, taking them in the order they can run. */
const withLosses = (
  calls: readonly WaitingCall[],
  vault: Address,
  borrowers: readonly UsdPrimeBorrower[] | null
): { call: WaitingCall; loss: ScheduledLoss | null }[] => {
  const counted = new Map(borrowers?.map((borrower) => [borrower.borrowerId, borrower.counted]));
  return calls.map((call) => {
    const change = isAddressEqual(call.target, vault) ? countedAfterCall(call.data) : undefined;
    if (change == null) return { call, loss: null };
    const { borrowerId, closesLoan } = change;
    const lossOf = (borrowerName: string, assets: bigint | null) => ({
      call,
      loss: { borrowerId, borrowerName, assets, readyAt: call.readyAt, closesLoan },
    });
    if (borrowers == null) return lossOf(`borrower ${borrowerId}`, null);
    const before = counted.get(borrowerId);
    // The vault refuses a write-down that raises what it counts, so that one books nothing.
    if (before == null || change.counted >= before) return { call, loss: null };
    counted.set(borrowerId, change.counted);
    const { name } = borrowers.find((borrower) => borrower.borrowerId === borrowerId)!;
    return lossOf(name, before - change.counted);
  });
};

export async function readUsdPrimeOutlook({
  client,
  vault,
  shareToken,
  pricing,
  blockNumber,
  creationBlockOf,
  signal,
}: {
  client: PublicClient;
  vault: Address;
  shareToken: Address;
  pricing: KnownPricing;
  blockNumber: bigint;
  /** The block a contract appeared in, or any block before it. */
  creationBlockOf: (contract: Address) => Promise<bigint>;
  signal?: AbortSignal;
}): Promise<UsdPrimeOutlook> {
  const block = await client.getBlock({ blockNumber });
  if (block.hash == null) throw new Error('The block came back without a hash.');
  const head = { number: blockNumber, hash: block.hash };
  const readSchedule = async (): Promise<WaitingCalls & { timelock: Address }> => {
    const timelock = await client.readContract({
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName: 'admin',
      blockNumber,
    });
    // An admin that is not a timelock announces nothing, and this read fails there rather than finding nothing waiting.
    await client.readContract({
      address: timelock,
      abi: timelockControllerAbi,
      functionName: 'getMinDelay',
      blockNumber,
    });
    const deploymentBlock = await creationBlockOf(timelock);
    return {
      ...(await readWaitingCalls({ client, timelock, deploymentBlock, head, signal })),
      timelock,
    };
  };
  const [loans, schedule] = await Promise.all([
    readLoans({
      client,
      vault,
      shareToken,
      pricing,
      blockNumber,
      chainTime: block.timestamp,
    }).catch(() => null),
    readSchedule().catch(() => null),
  ]);
  signal?.throwIfAborted();
  return {
    chainTime: block.timestamp,
    loans,
    schedule:
      schedule == null
        ? null
        : { ...schedule, calls: withLosses(schedule.calls, vault, loans?.borrowers ?? null) },
  };
}
