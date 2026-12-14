import { type Address, getAbiItem, type Hex, parseEventLogs, type PublicClient } from 'viem';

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

const MOVE_EVENTS = (
  ['WrittenDown', 'WriteDownCleared', 'Repaid', 'Forgiven', 'BorrowerClosed'] as const
).map((name) => getAbiItem({ abi: usdPrimeVaultAbi, name }));

export type ShareValueMoveKind = 'loss' | 'repayment' | 'forgiveness';

/** Everything of one kind in one block. */
export type ShareValueMove = {
  kind: ShareValueMoveKind;
  blockNumber: bigint;
  /** The loss booked, the money that came back beyond what was still counted, or the debt let go. */
  assets: bigint;
};

export type ShareValueHistory = {
  /** Oldest first. */
  moves: ShareValueMove[];
  /** False when part of the vault's history did not read, so a move may be missing. */
  complete: boolean;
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
    key: `shareValueMoves:${client.chain?.id ?? 0}:${vault.toLowerCase()}:${creationBlock}`,
    deploymentBlock: creationBlock,
    head,
    query: (fromBlock, toBlock) =>
      client.getLogs({ address: vault, events: MOVE_EVENTS, fromBlock, toBlock }),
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
  const writtenDown = new Set<bigint>();
  // A repayment that clears what is owed ends the write-down in an event before its own `Repaid`.
  const clearedIn = new Map<bigint, bigint>();
  for (const log of parseEventLogs({ abi: usdPrimeVaultAbi, logs: asLogs(found.logs) })) {
    const { blockNumber } = log;
    switch (log.eventName) {
      case 'WrittenDown':
        writtenDown.add(log.args.borrowerId);
        add('loss', blockNumber, log.args.countedBefore - log.args.countedAfter);
        break;
      case 'WriteDownCleared':
        writtenDown.delete(log.args.borrowerId);
        clearedIn.set(log.args.borrowerId, blockNumber);
        break;
      case 'Repaid':
        // On a loan never written down, money over what is counted is late interest and fees: earnings, not a loss undone.
        if (
          writtenDown.has(log.args.borrowerId) ||
          clearedIn.get(log.args.borrowerId) === blockNumber
        ) {
          add('repayment', blockNumber, log.args.gain);
        }
        break;
      case 'Forgiven':
        add('forgiveness', blockNumber, log.args.owedBefore - log.args.owedAfter);
        break;
      case 'BorrowerClosed': {
        const { countedDropped, owedDropped } = log.args;
        add('loss', blockNumber, countedDropped);
        if (owedDropped > countedDropped) {
          add('forgiveness', blockNumber, owedDropped - countedDropped);
        }
        break;
      }
    }
  }
  return { moves, complete: found.complete };
}

/** Why a window's growth is not given as a yearly rate. */
export type NotYearly = 'loss' | 'repayment' | 'fell' | 'unchecked';

/**
 * Why the share value's growth over a window cannot be read as a yearly rate, or undefined when it can: compounding a
 * loss, or money back after one, over a year would repeat it many times. Interest only raises the share value, so one
 * that fell is never made into a rate either, even when no event says why, and nor is one whose events did not read.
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
  return history?.complete === true ? undefined : 'unchecked';
};
