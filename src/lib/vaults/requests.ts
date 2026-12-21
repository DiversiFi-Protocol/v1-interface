import {
  type Address,
  BaseError,
  ContractFunctionRevertedError,
  getAbiItem,
  type Hex,
  isAddressEqual,
  parseEventLogs,
  type PublicClient,
} from 'viem';

import { erc7540VaultAbi } from '@/abi/erc7540Vault';
import { stakedRailAbi } from '@/abi/stakedRail';

import {
  asLogs,
  browserLogScanCache,
  type LogScanCache,
  type LogScanResult,
  scanLogs,
} from './logScan';

/**
 * A wallet's requests at a request-and-claim vault (`erc7540`) or a queued-withdrawal vault
 * (`queued-withdrawal`).
 *
 * Neither kind keeps a list of a holder's request numbers, so they are found in the vault's own
 * request events, filtered on the wallet and scanned from the block the vault was created in with
 * the app's chunked, remembered log scan. Everything else is read from the vault: what each
 * request still has pending, and what is ready to claim.
 *
 * Plain version: the vault does not keep a list of your requests, so the app finds them in the
 * vault's history, then asks the vault how far along each one is.
 */

type ScanArgs = {
  client: PublicClient;
  vault: Address;
  account: Address;
  creationBlock: bigint;
  head: { number: bigint; hash: Hex; timestamp: bigint };
  cache?: LogScanCache;
  signal?: AbortSignal;
};

const scanner = ({ client, vault, account, creationBlock, head, cache, signal }: ScanArgs) => {
  const blockHashes = new Map<bigint, Promise<Hex | undefined>>();
  const blockHashAt = (blockNumber: bigint) => {
    const known = blockHashes.get(blockNumber);
    if (known != null) return known;
    const reading = client.getBlock({ blockNumber }).then(
      (block) => block.hash ?? undefined,
      () => undefined
    );
    blockHashes.set(blockNumber, reading);
    return reading;
  };
  const chainId = client.chain?.id ?? 0;
  return (
    name: string,
    query: (
      fromBlock: bigint,
      toBlock: bigint
    ) => Promise<LogScanResult['logs'] | readonly unknown[]>
  ) =>
    scanLogs({
      key: `vault:${chainId}:${vault.toLowerCase()}:${creationBlock}:${name}:${account.toLowerCase()}`,
      deploymentBlock: creationBlock,
      head,
      query: query as Parameters<typeof scanLogs>[0]['query'],
      blockHashAt,
      cache: cache ?? browserLogScanCache,
      signal,
    });
};

/** The request number a vault that keeps one pile per controller reports for every request. */
const AGGREGATE_REQUEST_ID = 0n;

const DEPOSIT_REQUEST = getAbiItem({ abi: erc7540VaultAbi, name: 'DepositRequest' });
const REDEEM_REQUEST = getAbiItem({ abi: erc7540VaultAbi, name: 'RedeemRequest' });

/** One request still waiting to settle, as the vault's history names it. */
export type WaitingRequest = {
  requestId: bigint;
  /** What it still has waiting: the asset for a deposit, shares for a withdrawal. */
  pending: bigint;
  /**
   * When it was made, in seconds since 1970, from its request event's block; for a vault that keeps
   * one pile per controller (request 0), the latest request into the pile. Undefined where the
   * history did not name it or its block did not read.
   */
  requestedAt: bigint | undefined;
};

export type AsyncVaultRequests = {
  settledDepositAssets: bigint;
  settledRedeemShares: bigint;
  depositClaimLimited: boolean;
  redeemClaimLimited: boolean;
  /** The asset the wallet has asked to deposit and the vault has not settled yet. */
  pendingDepositAssets: bigint;
  /** Settled deposits waiting to be claimed: the asset they were for, and the shares they buy. */
  claimableDepositAssets: bigint;
  claimableDepositShares: bigint;
  /** The shares the wallet has asked to redeem and the vault has not settled yet. */
  pendingRedeemShares: bigint;
  /** Settled redemptions waiting to be claimed: the shares they were for, and the asset they pay. */
  claimableRedeemShares: bigint;
  claimableRedeemAssets: bigint;
  /** The waiting shares and the claimable shares, each at today's price in the asset. */
  pendingRedeemSharesInAssets: bigint;
  claimableDepositSharesInAssets: bigint;
  /** Each request with something still waiting to settle, oldest first. */
  waitingDeposits: WaitingRequest[];
  waitingRedeems: WaitingRequest[];
  /** The chain's time at the block these were read at, in seconds since 1970. */
  chainTime: bigint;
  /** False when part of the history did not read, so a pending request may be missing. */
  complete: boolean;
};

/**
 * What a wallet has pending and ready to claim at an ERC-7540 vault.
 *
 * Pending amounts are each request's own `pending...Request(requestId, controller)`, summed over
 * the wallet's requests. What is ready to claim is the standard's `maxDeposit`/`maxMint` and
 * `maxRedeem`/`maxWithdraw` for the wallet as controller, which an asynchronous side answers with
 * exactly what a claim can take, across every settled request. A vault that keeps one pile per
 * controller reports request number 0 and answers 0 with the whole pile. So where the history
 * names no numbered request, request 0 is read whether the history found it or not: what such a
 * vault holds for the wallet then shows from the vault's current state alone, even where part of
 * the history did not read. Where it names numbered requests, only those are read, because a
 * vault that numbers its requests may answer 0 with the sum of them all, which added to them
 * would count each twice; the vault refusing a request 0 the history does not name counts as
 * nothing.
 *
 * Plain version: what you can claim, and what you have waiting at a vault that keeps one pile per
 * person, is asked of the vault directly, so it shows even if the vault's history cannot be read.
 */
export async function readAsyncVaultRequests(args: ScanArgs): Promise<AsyncVaultRequests> {
  const { client, vault, account, head } = args;
  const scan = scanner(args);
  const [deposits, redeems] = await Promise.all([
    scan('depositRequests', (fromBlock, toBlock) =>
      client.getLogs({
        address: vault,
        event: DEPOSIT_REQUEST,
        args: { controller: account },
        fromBlock,
        toBlock,
      })
    ),
    scan('redeemRequests', (fromBlock, toBlock) =>
      client.getLogs({
        address: vault,
        event: REDEEM_REQUEST,
        args: { controller: account },
        fromBlock,
        toBlock,
      })
    ),
  ]);
  args.signal?.throwIfAborted();

  type FoundRequest = { id: bigint; named: boolean; latestBlock: bigint | undefined };
  const requestsOf = (
    { logs, unverified }: LogScanResult,
    eventName: 'DepositRequest' | 'RedeemRequest'
  ): FoundRequest[] => {
    const madeHere = (stored: LogScanResult['logs']) =>
      parseEventLogs({ abi: erc7540VaultAbi, eventName, logs: asLogs(stored) }).filter(
        (log) => log.args.controller.toLowerCase() === account.toLowerCase()
      );
    const found = new Map<bigint, FoundRequest>();
    for (const { args: request, blockNumber } of madeHere(logs)) {
      const known = found.get(request.requestId)?.latestBlock;
      const latestBlock = known != null && known > blockNumber ? known : blockNumber;
      found.set(request.requestId, { id: request.requestId, named: true, latestBlock });
    }
    // The block of one of these may have been replaced: the vault is still asked about the request, which it may not know
    // or may have been sent at another time.
    for (const { args: request } of madeHere(unverified)) {
      const named = found.get(request.requestId)?.named ?? false;
      found.set(request.requestId, { id: request.requestId, named, latestBlock: undefined });
    }
    const numbered = [...found.values()]
      .filter(({ id }) => id !== AGGREGATE_REQUEST_ID)
      .sort((first, second) => (first.id < second.id ? -1 : 1));
    if (numbered.length > 0) return numbered;
    return [
      found.get(AGGREGATE_REQUEST_ID) ?? {
        id: AGGREGATE_REQUEST_ID,
        named: false,
        latestBlock: undefined,
      },
    ];
  };
  const read = <T>(functionName: string, callArgs: readonly unknown[]) =>
    client.readContract({
      address: vault,
      abi: erc7540VaultAbi,
      functionName,
      args: callArgs,
      blockNumber: head.number,
    } as unknown as Parameters<PublicClient['readContract']>[0]) as Promise<T>;
  const sum = (values: bigint[]) => values.reduce((total, value) => total + value, 0n);
  // Request 0 is read even when the history does not name it, and a vault that numbers its
  // requests may refuse it: that refusal is nothing pending under it. A request the history names
  // must read, or the figure would quietly leave it out.
  const readRequest = async (
    functionName:
      | 'pendingDepositRequest'
      | 'pendingRedeemRequest'
      | 'claimableDepositRequest'
      | 'claimableRedeemRequest',
    { id, named }: { id: bigint; named: boolean }
  ) => {
    try {
      return await read<bigint>(functionName, [id, account]);
    } catch (error) {
      const refused =
        error instanceof BaseError &&
        error.walk((inner) => inner instanceof ContractFunctionRevertedError) != null;
      if (!named && refused) return 0n;
      throw error;
    }
  };

  const depositRequests = requestsOf(deposits, 'DepositRequest');
  const redeemRequests = requestsOf(redeems, 'RedeemRequest');
  const [
    pendingDeposits,
    pendingRedeems,
    settledDeposits,
    settledRedeems,
    claimableDepositAssets,
    claimableDepositShares,
    claimableRedeemShares,
    claimableRedeemAssets,
  ] = await Promise.all([
    Promise.all(depositRequests.map((request) => readRequest('pendingDepositRequest', request))),
    Promise.all(redeemRequests.map((request) => readRequest('pendingRedeemRequest', request))),
    Promise.all(depositRequests.map((request) => readRequest('claimableDepositRequest', request))),
    Promise.all(redeemRequests.map((request) => readRequest('claimableRedeemRequest', request))),
    read<bigint>('maxDeposit', [account]),
    read<bigint>('maxMint', [account]),
    read<bigint>('maxRedeem', [account]),
    read<bigint>('maxWithdraw', [account]),
  ]);
  const settledDepositAssets = sum(settledDeposits);
  const settledRedeemShares = sum(settledRedeems);
  const depositClaimLimited =
    settledDepositAssets > 0n &&
    (claimableDepositAssets < settledDepositAssets || claimableDepositShares === 0n);
  const redeemClaimLimited =
    settledRedeemShares > 0n &&
    (claimableRedeemShares < settledRedeemShares || claimableRedeemAssets === 0n);
  const pendingRedeemShares = sum(pendingRedeems);
  const inAssets = (shares: bigint) =>
    shares === 0n ? Promise.resolve(0n) : read<bigint>('convertToAssets', [shares]);

  // When each waiting request was made, from its event's block. A block that does not read leaves
  // that one time out rather than failing every figure here.
  const blockTimes = new Map<bigint, Promise<bigint | undefined>>();
  const timeOfBlock = (blockNumber: bigint | undefined) => {
    if (blockNumber == null) return Promise.resolve(undefined);
    const known = blockTimes.get(blockNumber);
    if (known != null) return known;
    const reading = client.getBlock({ blockNumber }).then(
      (block) => block.timestamp,
      () => undefined
    );
    blockTimes.set(blockNumber, reading);
    return reading;
  };
  const waitingOf = (requests: FoundRequest[], pendings: bigint[]) =>
    Promise.all(
      requests.flatMap((request, index) =>
        pendings[index] > 0n
          ? [
              timeOfBlock(request.latestBlock).then((requestedAt) => ({
                requestId: request.id,
                pending: pendings[index],
                requestedAt,
              })),
            ]
          : []
      )
    );

  const [
    pendingRedeemSharesInAssets,
    claimableDepositSharesInAssets,
    waitingDeposits,
    waitingRedeems,
  ] = await Promise.all([
    inAssets(pendingRedeemShares),
    inAssets(claimableDepositShares),
    waitingOf(depositRequests, pendingDeposits),
    waitingOf(redeemRequests, pendingRedeems),
  ]);

  return {
    settledDepositAssets,
    settledRedeemShares,
    depositClaimLimited,
    redeemClaimLimited,
    pendingDepositAssets: sum(pendingDeposits),
    claimableDepositAssets,
    claimableDepositShares,
    pendingRedeemShares,
    claimableRedeemShares,
    claimableRedeemAssets,
    pendingRedeemSharesInAssets,
    claimableDepositSharesInAssets,
    waitingDeposits,
    waitingRedeems,
    chainTime: head.timestamp,
    complete: deposits.complete && redeems.complete,
  };
}

const WITHDRAWAL_REQUESTED = getAbiItem({ abi: stakedRailAbi, name: 'WithdrawalRequested' });

export type QueuedWithdrawal = {
  requestId: bigint;
  /** The asset the request pays, fixed when it was made. */
  assets: bigint;
  /** The vault can pay it now: a claim would go through. */
  isClaimable: boolean;
  /**
   * The earliest moment it can become payable, in seconds since 1970: the start of the epoch after
   * the one it was made in. Payable then only if the vault holds the asset by that time. Undefined while the event that
   * gives its epoch is of a block that did not read again, since the vault itself does not say the epoch.
   */
  earliestPayableAt: bigint | undefined;
};

export type QueuedWithdrawals = {
  /** Every request paying this wallet that has not been claimed, oldest first. */
  open: QueuedWithdrawal[];
  complete: boolean;
};

/**
 * The wallet's unclaimed withdrawal requests at a queued-withdrawal vault (stRAIL): every
 * `WithdrawalRequested` naming it as receiver, each read again with `withdrawalRequest(requestId)`
 * (whether it was claimed, and its fixed amount) and `isWithdrawalClaimable(requestId)`.
 *
 * A request is found by its receiver, the account its asset is paid to, because a claim, which
 * anyone may send, pays the receiver whoever made the request. This app always names the sender as
 * the receiver.
 */
export async function readQueuedWithdrawals(args: ScanArgs): Promise<QueuedWithdrawals> {
  const { client, vault, account, head } = args;
  const scan = scanner(args);
  const requested = await scan('withdrawalRequests', (fromBlock, toBlock) =>
    client.getLogs({
      address: vault,
      event: WITHDRAWAL_REQUESTED,
      args: { receiver: account },
      fromBlock,
      toBlock,
    })
  );
  args.signal?.throwIfAborted();

  const madeFor = (stored: LogScanResult['logs']) =>
    parseEventLogs({
      abi: stakedRailAbi,
      eventName: 'WithdrawalRequested',
      logs: asLogs(stored),
    }).filter((log) => log.args.receiver.toLowerCase() === account.toLowerCase());
  // Each request number with the epoch it was made in. One from a block that may have been replaced can have been given
  // out again since, in another epoch.
  const requestEpochs = new Map<bigint, bigint | undefined>([
    ...madeFor(requested.unverified).map(({ args }) => [args.requestId, undefined] as const),
    ...madeFor(requested.logs).map(({ args }) => [args.requestId, args.requestEpoch] as const),
  ]);
  if (requestEpochs.size === 0) return { open: [], complete: requested.complete };

  const atHead = { address: vault, abi: stakedRailAbi, blockNumber: head.number } as const;
  const [deployTime, snapshotInterval, epochLength] = await Promise.all([
    client.readContract({ ...atHead, functionName: 'STAKING_DEPLOY_TIME' }),
    client.readContract({ ...atHead, functionName: 'SNAPSHOT_INTERVAL' }),
    client.readContract({ ...atHead, functionName: 'EPOCH_LENGTH_IN_SNAPSHOT_INTERVALS' }),
  ]);
  const epochSeconds = snapshotInterval * epochLength;

  const states = await Promise.all(
    [...requestEpochs].map(async ([requestId, requestEpoch]) => {
      const [[receiver, claimed, assets], isClaimable] = await Promise.all([
        client.readContract({
          ...atHead,
          functionName: 'withdrawalRequest',
          args: [requestId],
        }),
        client.readContract({
          ...atHead,
          functionName: 'isWithdrawalClaimable',
          args: [requestId],
        }),
      ]);
      return {
        requestId,
        requestEpoch,
        // A number given out on a block since replaced can be nobody's now, or another wallet's.
        isOpen: isAddressEqual(receiver, account) && !claimed,
        assets,
        isClaimable,
      };
    })
  );

  return {
    open: states
      .filter(({ isOpen }) => isOpen)
      .map(({ requestId, requestEpoch, assets, isClaimable }) => ({
        requestId,
        assets,
        isClaimable,
        earliestPayableAt:
          requestEpoch == null ? undefined : deployTime + (requestEpoch + 1n) * epochSeconds,
      }))
      .sort((first, second) => (first.requestId < second.requestId ? -1 : 1)),
    complete: requested.complete,
  };
}
