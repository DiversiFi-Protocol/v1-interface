import {
  type Address,
  getAbiItem,
  type Hex,
  type Log,
  parseEventLogs,
  type PublicClient,
} from 'viem';

import { usdPrimeVaultAbi } from '@/abi/usdPrimeVault';

import { asLogs, browserLogScanCache, scanLogs } from './logScan';

/**
 * What moved the USD Prime share value in one step, or wiped out debt without moving it, from the vault's own events:
 * a loss booked, a repayment of money already booked as lost, and debt forgiven. Interest moves the share value every
 * second and is not among them.
 *
 * A loss at Aave has no event of its own (`setVenue` writes off what the old venue will not return), so it is not
 * listed here; the 30-day rate catches it as a share value that fell.
 *
 * Plain version: the dates money was lost, came back after being lost, or was let go.
 */

const MOVE_EVENT_NAMES = [
  'WrittenDown',
  'WriteDownCleared',
  'Repaid',
  'Forgiven',
  'BorrowerLedger',
  'BorrowerClosed',
] as const;
const MOVE_EVENTS = MOVE_EVENT_NAMES.map((name) => getAbiItem({ abi: usdPrimeVaultAbi, name }));

export type ShareValueMoveKind = 'loss' | 'repayment' | 'forgiveness';

/** Everything of one kind in one block. */
export type ShareValueMove = {
  kind: ShareValueMoveKind;
  blockNumber: bigint;
  /** The loss booked, the part of one that came back, or the debt let go. */
  assets: bigint;
};

export type ShareValueHistory = {
  /** Oldest first. */
  moves: ShareValueMove[];
  /** False when part of the vault's history did not read, so a move may be missing. */
  complete: boolean;
  /** The last block every move up to which is among `moves`; undefined when no block is. */
  readThrough: bigint | undefined;
  /** What write-downs took off each loan that has neither come back nor been let go, by borrower. */
  writtenOff: ReadonlyMap<bigint, bigint>;
};

const bigintMin = (a: bigint, b: bigint) => (a < b ? a : b);

const parseMoves = (logs: Log[]) => parseEventLogs({ abi: usdPrimeVaultAbi, logs });

/**
 * The ledger the vault writes straight after the forgiveness at `index`, for what that left counted. It throws where an
 * answer lacks it: the answer is short, and any amount put in its place would say how much of a loss can still come back.
 * The next ledger in the answer can be a later change's, of the same loan in the same transaction, so its place on the
 * chain is what says it is this one.
 */
const ledgerOfForgiveness = (logs: ReturnType<typeof parseMoves>, index: number) => {
  const forgiven = logs[index];
  const ledger = logs[index + 1];
  if (
    forgiven.eventName !== 'Forgiven' ||
    ledger?.eventName !== 'BorrowerLedger' ||
    ledger.blockNumber !== forgiven.blockNumber ||
    ledger.logIndex !== forgiven.logIndex + 1
  ) {
    throw new Error('A forgiveness came back without its ledger.');
  }
  return ledger;
};

export async function readShareValueMoves({
  client,
  vault,
  assetDecimals,
  creationBlock,
  head,
  signal,
}: {
  client: PublicClient;
  vault: Address;
  assetDecimals: number;
  creationBlock: bigint;
  head: { number: bigint; hash: Hex };
  signal?: AbortSignal;
}): Promise<ShareValueHistory> {
  const found = await scanLogs({
    key: `shareValueMoves:${MOVE_EVENT_NAMES.join('+')}:${client.chain?.id ?? 0}:${vault.toLowerCase()}:${creationBlock}`,
    deploymentBlock: creationBlock,
    head,
    query: async (fromBlock, toBlock) => {
      const logs = parseMoves(
        await client.getLogs({ address: vault, events: MOVE_EVENTS, fromBlock, toBlock })
      );
      const ledgersOfForgiveness = logs.flatMap(({ eventName }, index) =>
        eventName === 'Forgiven' ? ledgerOfForgiveness(logs, index) : []
      );
      // The vault writes a ledger after every change, and the others are not needed.
      return logs.filter(
        (log) => log.eventName !== 'BorrowerLedger' || ledgersOfForgiveness.includes(log)
      );
    },
    blockHashAt: (blockNumber) =>
      client.getBlock({ blockNumber }).then(
        (block) => block.hash ?? undefined,
        () => undefined
      ),
    cache: browserLogScanCache,
    signal,
  });

  const moves: ShareValueMove[] = [];
  const add = (kind: ShareValueMoveKind, blockNumber: bigint, assets: bigint) => {
    // Under a cent: the rounding a repayment leaves behind.
    if (assets < 10n ** BigInt(Math.max(assetDecimals - 2, 0))) return;
    const inSameBlock = moves.find(
      (move) => move.kind === kind && move.blockNumber === blockNumber
    );
    if (inSameBlock != null) inSameBlock.assets += assets;
    else moves.push({ kind, blockNumber, assets });
  };
  const writtenOff = new Map<bigint, bigint>();
  const addRepayment = (borrowerId: bigint, blockNumber: bigint, gain: bigint) => {
    // Money over what is counted undoes a loss only up to that loss; the rest is late interest and fees, which are earnings.
    const lost = writtenOff.get(borrowerId) ?? 0n;
    const recovered = bigintMin(gain, lost);
    writtenOff.set(borrowerId, lost - recovered);
    add('repayment', blockNumber, recovered);
  };
  const logs = parseMoves(asLogs(found.logs));
  logs.forEach((log, index) => {
    const { blockNumber } = log;
    switch (log.eventName) {
      case 'WrittenDown': {
        const { borrowerId, countedBefore, countedAfter } = log.args;
        const loss = countedBefore - countedAfter;
        writtenOff.set(borrowerId, (writtenOff.get(borrowerId) ?? 0n) + loss);
        add('loss', blockNumber, loss);
        break;
      }
      case 'WriteDownCleared': {
        const { borrowerId } = log.args;
        // A repayment of everything owed emits this just before its own `Repaid`; a write-down or a forgiveness that
        // leaves nothing owed emits it too, with no repayment to follow.
        const next = logs[index + 1];
        if (
          next?.eventName === 'Repaid' &&
          next.transactionHash === log.transactionHash &&
          next.args.borrowerId === borrowerId
        ) {
          addRepayment(borrowerId, blockNumber, next.args.gain);
        }
        writtenOff.delete(borrowerId);
        break;
      }
      case 'Repaid':
        addRepayment(log.args.borrowerId, blockNumber, log.args.gain);
        break;
      case 'Forgiven': {
        const { borrowerId, owedBefore, owedAfter } = log.args;
        add('forgiveness', blockNumber, owedBefore - owedAfter);
        // Only what is still owed beyond the counted part can come back. The vault never forgives into the counted part.
        const { counted } = ledgerOfForgiveness(logs, index).args;
        writtenOff.set(
          borrowerId,
          bigintMin(writtenOff.get(borrowerId) ?? 0n, owedAfter - counted)
        );
        break;
      }
      case 'BorrowerClosed':
        // What was owed beyond this is not forgiven: the claim on the borrower goes on off the chain.
        add('loss', blockNumber, log.args.countedDropped);
        break;
    }
  });
  return { moves, complete: found.complete, readThrough: found.readThrough, writtenOff };
}

/** Why a window's growth is not given as a yearly rate. */
export type NotYearly = 'loss' | 'repayment' | 'fell' | 'unchecked';

/**
 * Why the share value's growth over a window cannot be read as a yearly rate, or undefined when it can: compounding a
 * loss, or money back after one, over a year would repeat it many times. Interest only raises the share value, so one
 * that fell is never made into a rate either, even when no event says why, and nor is one whose events have not read up
 * to the window's end: the price there can be newer than the block the events were read at.
 */
export const whyNotYearly = (
  { fromBlock, toBlock, growth }: { fromBlock: bigint; toBlock: bigint; growth: number },
  history: ShareValueHistory | null
): NotYearly | undefined => {
  const inWindow = (history?.moves ?? []).filter(
    ({ blockNumber }) => blockNumber > fromBlock && blockNumber <= toBlock
  );
  if (inWindow.some(({ kind }) => kind === 'loss')) return 'loss';
  if (inWindow.some(({ kind }) => kind === 'repayment')) return 'repayment';
  if (growth < 1) return 'fell';
  return history?.readThrough != null && history.readThrough >= toBlock ? undefined : 'unchecked';
};
