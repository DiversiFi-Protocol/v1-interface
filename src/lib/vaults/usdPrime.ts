// Ported from v2-interface (src/lib/miscVaults/usdPrime.ts), with the vault entry type renamed and the moved views read
// from the lens.
import type { QueryClient } from '@tanstack/react-query';
import {
  type Address,
  erc20Abi,
  isAddressEqual,
  maxUint256,
  parseAbi,
  type PublicClient,
  zeroAddress,
} from 'viem';

import { usdPrimeDepositScreenerAbi } from '@/abi/usdPrimeDepositScreener';
import { usdPrimeLensAbi } from '@/abi/usdPrimeLens';
import { usdPrimeVaultAbi } from '@/abi/usdPrimeVault';
import { usdPrimeWithdrawalScreenerAbi } from '@/abi/usdPrimeWithdrawalScreener';
import { chain } from '@/constants/chain';
import type { VaultEntry } from '@/constants/vaults';

import { readLensVault } from './projectedRate';

/** The one read of dfi-vaults' `ILiquidityVenue` this page needs: whether the vault's venue balance can be read. */
const venueAbi = parseAbi(['function balance() view returns (uint256)']);

/**
 * Everything the USD Prime page shows about one wallet, read at one block from the core vault, its
 * two screening contracts and, for what is ahead in the vault's queues, its lens. Nothing is scanned
 * from logs: the contracts list each controller's request ids (`depositRequestsOf`,
 * `redeemRequestsOf`, `requestsOf`) and every request's record, so a wallet's requests are complete
 * whenever it has at most `REQUESTS_SHOWN` of each kind.
 *
 * Routing: a whitelisted wallet requests at the core vault; every other wallet requests at a
 * screening contract, which is used only once the chain confirms it belongs to this vault (its
 * `core()` is the vault and the vault whitelists it). A screened request that the operator
 * approved becomes a core request whose owner is the screener and whose controller is the wallet,
 * so it is listed once, from the core vault, and it can no longer be cancelled. Claims of shares
 * and USDC always happen at the core vault.
 *
 * Plain version: this reads, for one wallet, what it can do at USD Prime and every request it has
 * made there, from the vault, the two checking contracts and the vault's read-only helper, all at the
 * same moment.
 */

/** How many of a wallet's most recent requests of each kind are read and listed. */
export const REQUESTS_SHOWN = 25n;

export type UsdPrimeRequestStatus =
  | 'screening'
  | 'queued'
  | 'settled'
  | 'cancelled'
  | 'returned'
  | 'rejected'
  | 'frozen';

/** Where a request lives, which decides which contract cancels or requeues it. */
export type UsdPrimeRequestPlace = 'vault' | 'deposit-screener' | 'withdrawal-screener';

export type UsdPrimeRequest = {
  place: UsdPrimeRequestPlace;
  direction: 'deposit' | 'withdrawal';
  id: bigint;
  /** USDC for a deposit, shares for a withdrawal. */
  amount: bigint;
  maxFee: bigint;
  status: UsdPrimeRequestStatus;
  /** When the wallet made the request; for a request a screener passed into the vault, when it was made at the
   *  screener, not when it was approved there, unless that screener record is not among those read
   *  (`timeIsQueueEntry`). */
  requestedAt: bigint;
  /** True when `requestedAt` is only when the request joined the vault's queue: a screened request whose screener
   *  record is past the newest `REQUESTS_SHOWN`, or one requeued under a new id. */
  timeIsQueueEntry: boolean;
  /** True when the request came through a screening contract. */
  screened: boolean;
  /** True once DiversiFi has checked a screened request: approved (now in the vault), turned down or handed back at the
   *  check. A request still waiting to be checked, held aside before its check, or cancelled is not. */
  checked: boolean;
  /** Shares issued (deposit) or USDC set aside (withdrawal), once settled. */
  result: bigint;
  /** Fee charged so far, in USDC: the vault's at settlement, or a screener's at screening. */
  feePaid: bigint;
  /** What is queued ahead of it (USDC or shares), while it waits in a queue. Unknown in the vault's queue without a
   *  lens of this vault that answers. */
  ahead: bigint | undefined;
  canCancel: boolean;
  /**
   * While it waits (to be checked, in the queue or held aside), what it is worth in USDC now: a
   * deposit its USDC, a withdrawal its shares at today's price (`convertToAssets`).
   */
  valueInAssets: bigint | undefined;
  /**
   * For a vault request a screener passed in, what the wallet asked the screener for: the amount
   * requested (USDC or shares), the screening fee kept from it (USDC for a deposit, shares for a
   * withdrawal) and the most it accepted in fees in all. The vault's own record holds only what was
   * left after the fee, and the maximum left for the vault's fee. Undefined when the screener's
   * record is not among those read.
   */
  screening?: { requested: bigint; fee: bigint; maxFee: bigint };
  /**
   * For a withdrawal waiting to be checked or in the vault's queue: what today's cash lacks to pay everything queued
   * ahead of it and the request itself (`UsdPrimeCash`). Undefined when that is not known: no lens of this vault, a
   * position or value that did not read, Aave's cash unread while today's known cash falls short, or a venue the vault
   * cannot read, when it settles nothing at all.
   */
  cashShortfall?: UsdPrimeShortfall;
};

/**
 * What today's cash lacks to pay a waiting withdrawal and everything ahead of it, in USDC: 0 when it covers them.
 * `isUpperBound` when withdrawals waiting to be checked ahead of it are counted whole, their screening fees too, which
 * never reach the vault's queue, so it may lack less.
 */
export type UsdPrimeShortfall = { assets: bigint; isUpperBound: boolean };

const STATUS_WORDS: Record<UsdPrimeRequestStatus, string> = {
  screening: 'Waiting to be checked',
  queued: 'Waiting in the vault’s queue',
  settled: 'Settled',
  cancelled: 'Cancelled',
  returned: 'Handed back whole, with no fee',
  rejected: 'Turned down at screening; the screening fee was kept',
  frozen: 'Held aside: this wallet is frozen',
};

/**
 * Where a request stands, in the words the vault page uses. The vault returns only what reached it, so a screened
 * request it returns has already paid its screening fee, while one returned at its check has paid nothing.
 */
export const usdPrimeStatusWords = ({
  status,
  place,
  screened,
}: Pick<UsdPrimeRequest, 'status' | 'place' | 'screened'>) =>
  status === 'returned' && place === 'vault' && screened
    ? 'Handed back, less the screening fee'
    : STATUS_WORDS[status];

export type UsdPrimeFees = {
  depositFeeWad: bigint;
  withdrawalFeeWad: bigint;
  flatDepositFee: bigint;
  flatWithdrawalFee: bigint;
  performanceFeeWad: bigint;
  feeRecipient: Address;
};

export type UsdPrimeState = {
  depositScreener: Address;
  withdrawalScreener: Address;
  /** Both screening contracts point at this vault and are whitelisted by it. */
  screenersVerified: boolean;
  depositsOpen: boolean;
  /**
   * The vault has a venue whose `balance()` read fails. Its views then value the venue at zero, so the share price
   * and everything built on it read far too low, and it refuses to settle until the read works again.
   */
  venueUnreadable: boolean;
  fees: UsdPrimeFees;
  depositScreeningFee: bigint;
  /** The vault's smallest deposit request, in USDC (`minDeposit`); a screened one must leave it after
   *  the screening fee. */
  minimumDeposit: bigint;
  /** The vault's smallest withdrawal request, in shares (`minRedeemShares`); a screened one must leave
   *  it after the screening fee in shares. */
  minimumRedeemShares: bigint;
  withdrawalScreeningFee: bigint;
  /** The withdrawal screening fee in shares at today's price, rounded up. */
  withdrawalScreeningFeeShares: bigint;
  chainTime: bigint;
  /** Today's cash, read from the vault's lens: undefined without a lens of this vault, null when it did not read. */
  cash?: UsdPrimeCash | null;
  wallet?: UsdPrimeWalletState;
};

/**
 * What a new withdrawal could be paid from at the next settlement, for the wallet's route (a screened route when no
 * wallet is connected), read at the snapshot's block. Settlement pays withdrawals whole and in order, at one price per
 * call, pulling from Aave what the vault's idle cash lacks, and stops at the first one it cannot pay (dfi-vaults
 * `UsdPrimeRequestBook.settleRedemptions`). So a new request is paid then only if today's cash covers everything queued
 * ahead of it as well as itself. This is today's figure, not a promise: loans repaid, deposits settled, interest and
 * other withdrawals all move it before then.
 *
 * Plain version: how much money the vault could hand out today, after the people already in line ahead of you.
 */
export type UsdPrimeCash = {
  /** The vault's idle cash plus what Aave would hand back for its whole position now (the lens's `liquidNow`). */
  liquidNow: bigint;
  /** False when what Aave would hand back did not read: `liquidNow` then counts it as nothing, so it is only a floor. */
  venueCashKnown: boolean;
  /** The shares in waiting requests of the vault's redemption queue. */
  vaultQueueShares: bigint;
  /** For a screened route, the shares waiting to be checked, counted whole: screening passes them into the vault's
   *  queue in order, less their screening fees, which this does not take off. 0 for a listed wallet's route. */
  screeningQueueShares: bigint;
  /** What waits ahead of a new withdrawal, in USDC at today's price: `vaultQueueShares` and `screeningQueueShares`. */
  queuedAheadAssets: bigint;
  /** `liquidNow` less `queuedAheadAssets`, floored at 0, and 0 while the vault cannot read its venue: it then settles
   *  nothing. Only a floor (`isFloor`) while Aave's cash did not read or shares wait to be checked. */
  availableNow: bigint;
  /** True when `availableNow` may be low: `venueCashKnown` is false, or `screeningQueueShares` counts screening fees. */
  isFloor: boolean;
  /** `availableNow` in shares at today's price, rounded down. */
  availableShares: bigint;
  /**
   * The most shares a split's first part may put in the vault's queue: `availableNow` less a margin of `liquidNow`
   * over `SPLIT_MARGIN_DIVISOR`, in shares, rounded down. The share price keeps rising until settlement on everything
   * queued, and a request that outgrows today's cash by one unit waits whole, so the first part keeps that margin.
   */
  splitFirstShares: bigint;
};

/** A split's first part keeps `liquidNow / 200`, 0.5% of today's cash, under `availableNow`. */
export const SPLIT_MARGIN_DIVISOR = 200n;

export type UsdPrimeWalletState = {
  account: Address;
  isWhitelisted: boolean;
  isFrozen: boolean;
  claimableDepositAssets: bigint;
  claimableDepositShares: bigint;
  claimableRedeemShares: bigint;
  claimableRedeemAssets: bigint;
  /** USDC from returned deposits whose direct transfer failed, to pull from the vault. */
  returnedAssets: bigint;
  /** USDC from rejected or returned screened deposits whose direct transfer failed. */
  refundable: bigint;
  /** What the wallet has approved: USDC to the vault and to the deposit screener, shares to the
   *  withdrawal screener. */
  assetAllowanceToVault: bigint;
  assetAllowanceToDepositScreener: bigint;
  shareAllowanceToWithdrawalScreener: bigint;
  requests: UsdPrimeRequest[];
  /** False when the wallet has more requests of some kind than are read. */
  complete: boolean;
  /** Totals over the open requests listed: waiting to be screened, queued, or held aside. */
  pendingDepositAssets: bigint;
  pendingRedeemShares: bigint;
  /** Those shares, and the shares ready to claim, at today's price (`convertToAssets`). */
  pendingRedeemSharesInAssets: bigint;
  claimableDepositSharesInAssets: bigint;
};

/** The statuses of a request still waiting on something: a check, the queue, or an unfreeze. */
export const OPEN_STATUSES: readonly UsdPrimeRequestStatus[] = ['screening', 'queued', 'frozen'];

const CORE_STATUS: Record<number, UsdPrimeRequestStatus> = {
  1: 'queued',
  2: 'settled',
  3: 'cancelled',
  4: 'returned',
  5: 'rejected',
  6: 'frozen',
};

/** A screener's `Approved` request is listed from the vault, so it has no status of its own here. */
const SCREENER_STATUS: Record<number, UsdPrimeRequestStatus | 'approved'> = {
  1: 'screening',
  2: 'approved',
  3: 'rejected',
  4: 'cancelled',
  5: 'returned',
  6: 'frozen',
};

type CoreRecord = {
  controller: Address;
  owner: Address;
  amount: bigint;
  maxFee: bigint;
  result: bigint;
  feePaid: bigint;
  requestedAt: bigint;
  status: number;
};

type ScreenerRecord = {
  controller: Address;
  owner: Address;
  maxFee: bigint;
  /** The screening fee kept, in USDC (deposit screener) or shares (withdrawal screener). */
  screeningFeePaid?: bigint;
  screeningFeeShares?: bigint;
  coreRequestId: bigint;
  requestedAt: bigint;
  status: number;
};

/** The newest `REQUESTS_SHOWN` ids of a paged id list, and whether that is all of them. */
async function newestIds(
  read: (start: bigint, count: bigint) => Promise<readonly [readonly bigint[], bigint]>
): Promise<{ ids: readonly bigint[]; complete: boolean }> {
  const [, total] = await read(0n, 0n);
  const start = total > REQUESTS_SHOWN ? total - REQUESTS_SHOWN : 0n;
  const [ids] = await read(start, REQUESTS_SHOWN);
  return { ids, complete: total <= REQUESTS_SHOWN };
}

/**
 * The entry's lens, once it has said that it reads this vault: the address of the lens is typed into the list, so
 * another vault's must never answer for this one. A lens never changes its vault, so an answer is kept for as long as
 * the page is open. Undefined with no lens listed or another vault's lens. A read that brings no address (a node that
 * did not answer, a revert, an empty reply) throws and is not kept, so every caller can ask again.
 */
export async function findOwnLens(
  queryClient: QueryClient,
  client: PublicClient,
  entry: VaultEntry
): Promise<Address | undefined> {
  const { address, lens } = entry;
  if (lens == null) return undefined;
  const lensVault = await queryClient.fetchQuery({
    queryKey: ['lensVault', chain.id, lens],
    queryFn: () => readLensVault(client, lens),
    staleTime: Infinity,
    gcTime: Infinity,
  });
  return isAddressEqual(lensVault, address) ? lens : undefined;
}

export async function readUsdPrimeState({
  client,
  entry,
  lens,
  account,
  blockNumber,
  chainTime,
}: {
  client: PublicClient;
  entry: VaultEntry;
  /** The vault's own lens (`findOwnLens`), for what is ahead in its queues. */
  lens?: Address;
  account?: Address;
  blockNumber: bigint;
  chainTime: bigint;
}): Promise<UsdPrimeState> {
  const vault = entry.address;
  const depositScreener = entry.depositScreener;
  const withdrawalScreener = entry.withdrawalScreener;
  if (depositScreener == null || withdrawalScreener == null) {
    throw new Error('The vault list does not name this vault’s screening contracts.');
  }
  const core = <T>(functionName: string, args: readonly unknown[] = []) =>
    client.readContract({
      address: vault,
      abi: usdPrimeVaultAbi,
      functionName,
      args,
      blockNumber,
    } as unknown as Parameters<typeof client.readContract>[0]) as Promise<T>;
  const depositScreen = <T>(functionName: string, args: readonly unknown[] = []) =>
    client.readContract({
      address: depositScreener,
      abi: usdPrimeDepositScreenerAbi,
      functionName,
      args,
      blockNumber,
    } as unknown as Parameters<typeof client.readContract>[0]) as Promise<T>;
  const withdrawalScreen = <T>(functionName: string, args: readonly unknown[] = []) =>
    client.readContract({
      address: withdrawalScreener,
      abi: usdPrimeWithdrawalScreenerAbi,
      functionName,
      args,
      blockNumber,
    } as unknown as Parameters<typeof client.readContract>[0]) as Promise<T>;

  const lensRead = <T>(lensAddress: Address, functionName: string, args: readonly unknown[] = []) =>
    client.readContract({
      address: lensAddress,
      abi: usdPrimeLensAbi,
      functionName,
      args,
      blockNumber,
    } as unknown as Parameters<typeof client.readContract>[0]) as Promise<T>;

  const [
    depositsOpen,
    feeConfig,
    depositScreeningFee,
    minimumDeposit,
    minimumRedeemShares,
    withdrawalScreeningFee,
    withdrawalScreeningFeeShares,
    depositScreenerCore,
    withdrawalScreenerCore,
    depositScreenerListed,
    withdrawalScreenerListed,
    venue,
  ] = await Promise.all([
    core<boolean>('depositsOpen'),
    core<UsdPrimeFees>('feeConfig'),
    depositScreen<bigint>('screeningFee'),
    core<bigint>('minDeposit'),
    core<bigint>('minRedeemShares'),
    withdrawalScreen<bigint>('screeningFee'),
    withdrawalScreen<bigint>('screeningFeeShares'),
    depositScreen<Address>('core'),
    withdrawalScreen<Address>('core'),
    core<boolean>('isWhitelisted', [depositScreener]),
    core<boolean>('isWhitelisted', [withdrawalScreener]),
    core<Address>('venue'),
  ]);
  const venueUnreadable =
    !isAddressEqual(venue, zeroAddress) &&
    (await client
      .readContract({ address: venue, abi: venueAbi, functionName: 'balance', blockNumber })
      .then(
        () => false,
        () => true
      ));
  const screenersVerified =
    isAddressEqual(depositScreenerCore, vault) &&
    isAddressEqual(withdrawalScreenerCore, vault) &&
    depositScreenerListed &&
    withdrawalScreenerListed;

  // Today's cash for a route: what the lens says the vault can pay now, less what the queues ahead would take of it.
  const readCash = async (screenedRoute: boolean): Promise<UsdPrimeCash | null | undefined> => {
    if (lens == null) return undefined;
    try {
      const [pool, vaultQueueShares, screeningQueueShares] = await Promise.all([
        lensRead<{ liquidity: { liquidNow: bigint; venuePayableKnown: boolean } }>(lens, 'pool'),
        // An id past the queue's end counts every waiting request in it.
        lensRead<bigint>(lens, 'redeemSharesAhead', [maxUint256]),
        screenedRoute ? withdrawalScreen<bigint>('sharesAhead', [maxUint256]) : 0n,
      ]);
      const { liquidNow, venuePayableKnown } = pool.liquidity;
      const aheadShares = vaultQueueShares + screeningQueueShares;
      const queuedAheadAssets =
        aheadShares === 0n ? 0n : await core<bigint>('convertToAssets', [aheadShares]);
      const availableNow =
        venueUnreadable || queuedAheadAssets >= liquidNow ? 0n : liquidNow - queuedAheadAssets;
      const margin = liquidNow / SPLIT_MARGIN_DIVISOR;
      const splitBudget = availableNow > margin ? availableNow - margin : 0n;
      const [availableShares, splitFirstShares] = await Promise.all([
        availableNow === 0n ? 0n : core<bigint>('convertToShares', [availableNow]),
        splitBudget === 0n ? 0n : core<bigint>('convertToShares', [splitBudget]),
      ]);
      return {
        liquidNow,
        venueCashKnown: venuePayableKnown,
        vaultQueueShares,
        screeningQueueShares,
        queuedAheadAssets,
        availableNow,
        isFloor: !venueUnreadable && (!venuePayableKnown || screeningQueueShares > 0n),
        availableShares,
        splitFirstShares,
      };
    } catch {
      return null;
    }
  };

  const state: UsdPrimeState = {
    depositScreener,
    withdrawalScreener,
    screenersVerified,
    depositsOpen,
    venueUnreadable,
    fees: {
      depositFeeWad: feeConfig.depositFeeWad,
      withdrawalFeeWad: feeConfig.withdrawalFeeWad,
      flatDepositFee: feeConfig.flatDepositFee,
      flatWithdrawalFee: feeConfig.flatWithdrawalFee,
      performanceFeeWad: feeConfig.performanceFeeWad,
      feeRecipient: feeConfig.feeRecipient,
    },
    depositScreeningFee,
    minimumDeposit,
    minimumRedeemShares,
    withdrawalScreeningFee,
    withdrawalScreeningFeeShares,
    chainTime,
  };
  // With no wallet, the route is not known, so the figure counts what waits to be checked too.
  if (account == null) return { ...state, cash: await readCash(true) };

  const asset = await core<Address>('asset');
  const isWhitelistedRead = core<boolean>('isWhitelisted', [account]);
  const [
    isWhitelisted,
    cash,
    isFrozen,
    claimableDepositAssets,
    claimableDepositShares,
    claimableRedeemShares,
    claimableRedeemAssets,
    returnedAssets,
    refundable,
    assetAllowanceToVault,
    assetAllowanceToDepositScreener,
    shareAllowanceToWithdrawalScreener,
    coreDeposits,
    coreRedeems,
    screenedDeposits,
    screenedRedeems,
  ] = await Promise.all([
    isWhitelistedRead,
    // Today's cash for this wallet's route, read beside the wallet's own reads.
    isWhitelistedRead.then((whitelisted) => readCash(!whitelisted)),
    core<boolean>('isFrozen', [account]),
    // The controller's totals by ERC-7540's request id 0, which answer while it is frozen, when
    // `maxDeposit` and `maxRedeem` read zero; `maxMint` and `maxWithdraw` stay zero then.
    core<bigint>('claimableDepositRequest', [0n, account]),
    core<bigint>('maxMint', [account]),
    core<bigint>('claimableRedeemRequest', [0n, account]),
    core<bigint>('maxWithdraw', [account]),
    core<bigint>('returnedAssets', [account]),
    depositScreen<bigint>('refundable', [account]),
    client.readContract({
      address: asset,
      abi: erc20Abi,
      functionName: 'allowance',
      args: [account, vault],
      blockNumber,
    }),
    client.readContract({
      address: asset,
      abi: erc20Abi,
      functionName: 'allowance',
      args: [account, depositScreener],
      blockNumber,
    }),
    client.readContract({
      address: vault,
      abi: erc20Abi,
      functionName: 'allowance',
      args: [account, withdrawalScreener],
      blockNumber,
    }),
    newestIds((start, count) =>
      core<readonly [readonly bigint[], bigint]>('depositRequestsOf', [account, start, count])
    ),
    newestIds((start, count) =>
      core<readonly [readonly bigint[], bigint]>('redeemRequestsOf', [account, start, count])
    ),
    newestIds((start, count) =>
      depositScreen<readonly [readonly bigint[], bigint]>('requestsOf', [account, start, count])
    ),
    newestIds((start, count) =>
      withdrawalScreen<readonly [readonly bigint[], bigint]>('requestsOf', [account, start, count])
    ),
  ]);

  // What today's cash lacks to pay `sharesThrough`, the shares queued up to and including a request; an upper bound when
  // they count requests waiting to be checked whole.
  const shortfallThrough = async (
    sharesThrough: bigint,
    isUpperBound: boolean
  ): Promise<UsdPrimeShortfall | undefined> => {
    if (cash == null || venueUnreadable) return undefined;
    // A value that does not read leaves this one row's shortfall unknown, not the whole snapshot.
    const needed = await core<bigint>('convertToAssets', [sharesThrough]).catch(() => undefined);
    if (needed == null) return undefined;
    if (needed <= cash.liquidNow) return { assets: 0n, isUpperBound: false };
    // Aave's cash counted as nothing makes a shortfall look larger than it is.
    return cash.venueCashKnown ? { assets: needed - cash.liquidNow, isUpperBound } : undefined;
  };

  // A screener's record of each request it approved, by the vault request it became.
  const screeningOf = new Map<
    string,
    { screening: NonNullable<UsdPrimeRequest['screening']>; requestedAt: bigint }
  >();
  const isScreener = (owner: Address) =>
    isAddressEqual(owner, depositScreener) || isAddressEqual(owner, withdrawalScreener);

  const openValue = async (
    direction: 'deposit' | 'withdrawal',
    status: UsdPrimeRequestStatus,
    amount: bigint
  ) =>
    !OPEN_STATUSES.includes(status)
      ? undefined
      : direction === 'deposit' || amount === 0n
        ? amount
        : core<bigint>('convertToAssets', [amount]);

  const coreRequest = async (direction: 'deposit' | 'withdrawal', id: bigint) => {
    const record = await core<CoreRecord>(
      direction === 'deposit' ? 'depositRequest' : 'redeemRequest',
      [id]
    );
    const status = CORE_STATUS[record.status];
    if (status == null) return null;
    // A position the lens does not answer is left unknown: the request and its cancel come from the vault.
    const ahead =
      status === 'queued' && lens != null
        ? await client
            .readContract({
              address: lens,
              abi: usdPrimeLensAbi,
              functionName: direction === 'deposit' ? 'depositAssetsAhead' : 'redeemSharesAhead',
              args: [id],
              blockNumber,
            })
            .catch(() => undefined)
        : undefined;
    const screened = isScreener(record.owner);
    const screenerRecord = screened
      ? screeningOf.get(
          `${direction === 'deposit' ? 'deposit-screener' : 'withdrawal-screener'}-${id}`
        )
      : undefined;
    const request: UsdPrimeRequest = {
      place: 'vault',
      direction,
      id,
      amount: record.amount,
      maxFee: record.maxFee,
      status,
      // The vault records a screened request when the screener approves it; the wallet made it earlier, at the
      // screener.
      requestedAt: screenerRecord?.requestedAt ?? record.requestedAt,
      timeIsQueueEntry: screened && screenerRecord == null,
      screened,
      // A requeued request's old id reads as cancelled, and a cancelled request is not called checked.
      checked: screened && status !== 'cancelled',
      result: record.result,
      feePaid: record.feePaid,
      ahead,
      // Only the owner cancels at the vault, so a request passed in by a screener cannot be.
      canCancel: status === 'queued' && !screened && isAddressEqual(record.owner, account),
      valueInAssets: await openValue(direction, status, record.amount),
      screening: screenerRecord?.screening,
      cashShortfall:
        direction === 'withdrawal' && status === 'queued' && ahead != null
          ? await shortfallThrough(ahead + record.amount, false)
          : undefined,
    };
    return request;
  };

  const screenerRequest = async (place: 'deposit-screener' | 'withdrawal-screener', id: bigint) => {
    const read = place === 'deposit-screener' ? depositScreen : withdrawalScreen;
    const record = await read<ScreenerRecord & { assets?: bigint; shares?: bigint }>(
      'screeningRequest',
      [id]
    );
    const status = SCREENER_STATUS[record.status];
    // Approved requests are listed from the vault, where they now wait or were settled; what was asked
    // for, the screening fee and when it was asked are kept for that listing.
    if (status === 'approved') {
      screeningOf.set(`${place}-${record.coreRequestId}`, {
        screening: {
          requested: (place === 'deposit-screener' ? record.assets : record.shares) ?? 0n,
          fee:
            (place === 'deposit-screener' ? record.screeningFeePaid : record.screeningFeeShares) ??
            0n,
          maxFee: record.maxFee,
        },
        requestedAt: record.requestedAt,
      });
    }
    if (status == null || status === 'approved') return null;
    const ahead =
      status === 'screening'
        ? await read<bigint>(place === 'deposit-screener' ? 'assetsAhead' : 'sharesAhead', [id])
        : undefined;
    // USDC for a deposit; a rejected withdrawal pays its screening fee in shares, which `screening` carries.
    const fee = place === 'deposit-screener' ? (record.screeningFeePaid ?? 0n) : 0n;
    const shares = record.shares ?? 0n;
    // Once checked, it joins the end of the vault's queue less today's screening fee in shares. What waits to be checked
    // ahead of it is counted whole, fees and all, so the shortfall is then only an upper bound.
    const cashShortfall =
      place === 'withdrawal-screener' && status === 'screening' && ahead != null && cash != null
        ? await shortfallThrough(
            cash.vaultQueueShares +
              ahead +
              (shares > withdrawalScreeningFeeShares ? shares - withdrawalScreeningFeeShares : 0n),
            ahead > 0n
          )
        : undefined;
    const request: UsdPrimeRequest = {
      place,
      direction: place === 'deposit-screener' ? 'deposit' : 'withdrawal',
      id,
      amount: (place === 'deposit-screener' ? record.assets : record.shares) ?? 0n,
      maxFee: record.maxFee,
      status,
      requestedAt: record.requestedAt,
      timeIsQueueEntry: false,
      screened: true,
      // Cancelled and frozen requests left the screener before their check.
      checked: status === 'rejected' || status === 'returned',
      result: 0n,
      feePaid: fee,
      ahead,
      canCancel:
        status === 'screening' &&
        (isAddressEqual(record.owner, account) || isAddressEqual(record.controller, account)),
      valueInAssets: await openValue(
        place === 'deposit-screener' ? 'deposit' : 'withdrawal',
        status,
        (place === 'deposit-screener' ? record.assets : record.shares) ?? 0n
      ),
      screening:
        place === 'withdrawal-screener' && status === 'rejected'
          ? {
              requested: record.shares ?? 0n,
              fee: record.screeningFeeShares ?? 0n,
              maxFee: record.maxFee,
            }
          : undefined,
      cashShortfall,
    };
    return request;
  };

  // The screeners' records first, so the vault requests they passed in can name what was asked for.
  const screenerRequests = await Promise.all([
    ...screenedDeposits.ids.map((id) => screenerRequest('deposit-screener', id)),
    ...screenedRedeems.ids.map((id) => screenerRequest('withdrawal-screener', id)),
  ]);
  const requests = [
    ...(await Promise.all([
      ...coreDeposits.ids.map((id) => coreRequest('deposit', id)),
      ...coreRedeems.ids.map((id) => coreRequest('withdrawal', id)),
    ])),
    ...screenerRequests,
  ]
    .filter((request): request is UsdPrimeRequest => request != null)
    .sort((left, right) =>
      left.requestedAt === right.requestedAt
        ? Number(right.id - left.id)
        : Number(right.requestedAt - left.requestedAt)
    );

  const open = requests.filter((request) => OPEN_STATUSES.includes(request.status));
  const pendingDepositAssets = open
    .filter((request) => request.direction === 'deposit')
    .reduce((total, request) => total + request.amount, 0n);
  const pendingRedeemShares = open
    .filter((request) => request.direction === 'withdrawal')
    .reduce((total, request) => total + request.amount, 0n);
  const [pendingRedeemSharesInAssets, claimableDepositSharesInAssets] = await Promise.all([
    pendingRedeemShares === 0n ? 0n : core<bigint>('convertToAssets', [pendingRedeemShares]),
    claimableDepositShares === 0n ? 0n : core<bigint>('convertToAssets', [claimableDepositShares]),
  ]);

  return {
    ...state,
    cash,
    wallet: {
      pendingDepositAssets,
      pendingRedeemShares,
      pendingRedeemSharesInAssets,
      claimableDepositSharesInAssets,
      account,
      isWhitelisted,
      isFrozen,
      claimableDepositAssets,
      claimableDepositShares,
      claimableRedeemShares,
      claimableRedeemAssets,
      returnedAssets,
      refundable,
      assetAllowanceToVault,
      assetAllowanceToDepositScreener,
      shareAllowanceToWithdrawalScreener,
      requests,
      complete:
        coreDeposits.complete &&
        coreRedeems.complete &&
        screenedDeposits.complete &&
        screenedRedeems.complete,
    },
  };
}

/**
 * The maximum fee a form offers before the wallet edits it: twice the expected fee, rounded up to a
 * cent, so an ordinary fee change before settlement does not hand the request back, while a large
 * one still does.
 */
export const defaultMaxFee = (expected: bigint, assetDecimals: number) => {
  // Rounded up to a hundredth of a unit (a cent of USDC), so it reads as an ordinary amount.
  const hundredth = assetDecimals >= 2 ? 10n ** BigInt(assetDecimals - 2) : 1n;
  const raw = expected * 2n;
  return ((raw + hundredth - 1n) / hundredth) * hundredth;
};
