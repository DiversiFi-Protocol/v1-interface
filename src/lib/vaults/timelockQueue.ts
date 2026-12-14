import { type Address, getAbiItem, type Hex, parseEventLogs, type PublicClient } from 'viem';

import { TIMELOCK_DONE_TIMESTAMP, timelockControllerAbi } from '@/abi/timelockController';

import { asLogs, browserLogScanCache, scanLogs } from './logScan';

const CALL_EVENT_NAMES = ['CallScheduled', 'CallExecuted', 'Cancelled'] as const;
const CALL_EVENTS = CALL_EVENT_NAMES.map((name) =>
  getAbiItem({ abi: timelockControllerAbi, name })
);

/** One call waiting in a timelock, as it was scheduled. */
export type WaitingCall = {
  /** The operation it belongs to, which runs every call in it or none. */
  operationId: Hex;
  target: Address;
  data: Hex;
  /** The time from which its operation may run, in seconds since 1970. It may run later, or be cancelled first. */
  readyAt: bigint;
};

export type WaitingCalls = {
  /** Soonest first, and within one operation in the order they run. */
  calls: WaitingCall[];
  /** False when part of the timelock's history, or whether an operation still waits, did not read. */
  complete: boolean;
};

/**
 * Every call waiting in a timelock at one block. The timelock keeps no list of them, so its events say which were
 * scheduled and neither run nor cancelled since, and then it is asked when each of those can run: an answer of 0 or 1
 * settles one whose last event did not read. Asking only about what still waits keeps the read small however long the
 * timelock's history grows. An event of a block that may since have been replaced can only add to what is asked: a call
 * run or cancelled there may still wait.
 *
 * Plain version: every change that has been announced and has neither happened nor been called off.
 */
export async function readWaitingCalls({
  client,
  timelock,
  deploymentBlock,
  head,
  signal,
}: {
  client: PublicClient;
  timelock: Address;
  /** The block the timelock was deployed in, or any block before it. */
  deploymentBlock: bigint;
  head: { number: bigint; hash: Hex };
  signal?: AbortSignal;
}): Promise<WaitingCalls> {
  const found = await scanLogs({
    key: `timelockCalls:${CALL_EVENT_NAMES.join('+')}:${client.chain?.id ?? 0}:${timelock.toLowerCase()}:${deploymentBlock}`,
    deploymentBlock,
    head,
    query: (fromBlock, toBlock) =>
      client.getLogs({ address: timelock, events: CALL_EVENTS, fromBlock, toBlock }),
    blockHashAt: (blockNumber) =>
      client.getBlock({ blockNumber }).then(
        (block) => block.hash ?? undefined,
        () => undefined
      ),
    cache: browserLogScanCache,
    signal,
  });
  // By operation, then by the call's place in it, so a call scheduled on both a replaced block and a newer one is one.
  const waiting = new Map<Hex, Map<bigint, Omit<WaitingCall, 'readyAt'>>>();
  for (const log of [
    ...parseEventLogs({ abi: timelockControllerAbi, logs: asLogs(found.logs) }),
    ...parseEventLogs({
      abi: timelockControllerAbi,
      eventName: 'CallScheduled',
      logs: asLogs(found.unverified),
    }),
  ]) {
    if (log.eventName === 'CallScheduled') {
      const { id, index, target, data } = log.args;
      const operation = waiting.get(id) ?? new Map<bigint, Omit<WaitingCall, 'readyAt'>>();
      waiting.set(id, operation.set(index, { operationId: id, target, data }));
    } else if (log.eventName === 'CallExecuted' || log.eventName === 'Cancelled') {
      waiting.delete(log.args.id);
    }
  }
  const readyTimes = new Map(
    await Promise.all(
      [...waiting.keys()].map(
        async (id) =>
          [
            id,
            await client
              .readContract({
                address: timelock,
                abi: timelockControllerAbi,
                functionName: 'getTimestamp',
                args: [id],
                blockNumber: head.number,
              })
              .catch(() => undefined),
          ] as const
      )
    )
  );
  const calls = [...waiting].flatMap(([id, operation]) => {
    const readyAt = readyTimes.get(id);
    // An unread one is not listed, and `complete` is false.
    return readyAt != null && readyAt > TIMELOCK_DONE_TIMESTAMP
      ? [...operation.values()].map((call) => ({ ...call, readyAt }))
      : [];
  });
  calls.sort((a, b) => (a.readyAt === b.readyAt ? 0 : a.readyAt < b.readyAt ? -1 : 1));
  return {
    calls,
    complete: found.complete && [...readyTimes.values()].every((readyAt) => readyAt != null),
  };
}
