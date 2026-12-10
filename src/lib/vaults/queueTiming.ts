import type { Address, PublicClient } from 'viem';

import { railgunStakingAbi } from '@/abi/railgunStaking';
import { stakedRailAbi } from '@/abi/stakedRail';

/**
 * When a withdrawal requested now at a queued-withdrawal vault (stRAIL) can be paid, and where the
 * vault's asset is, read at one block so the figures agree:
 *
 * - the next epoch starts at `STAKING_DEPLOY_TIME + (currentEpoch() + 1) * epoch length`, on the
 *   chain's clock: a request made now is payable no earlier than that (the same rule the open
 *   requests' "no earlier than" uses, `requests.ts`);
 * - `stakeableRail()` is the liquid asset nothing is owed from yet, which can pay a new request at
 *   that date; the queue is owed `withdrawalQueueTail() - paidWithdrawalsCumulative()`;
 * - `activeStakedRail()` is staked with Railgun and `unlockingRail()` already on its way out, and a
 *   stake the vault unlocks takes Railgun's `STAKE_LOCKTIME()` before its asset is back.
 *
 * Nothing here is a promise: deposits, other requests and the keeper's staking change every figure.
 *
 * Plain version: the date the next round starts, how much RAIL the vault has free to pay a new
 * withdrawal, how much is locked up in Railgun, and how long Railgun takes to hand locked RAIL back.
 */
export type QueueTiming = {
  /** When the next epoch starts, in seconds since 1970: the earliest a request made now is paid. */
  nextEpochStartsAt: bigint;
  epochSeconds: bigint;
  /** Liquid asset the queue and the fee are not owed: what can pay a new request at that date. */
  freeAssets: bigint;
  /** Asset owed to requests already in the queue and not yet paid. */
  owedToQueue: bigint;
  stakedAssets: bigint;
  unlockingAssets: bigint;
  /** How long an unlocked stake takes to come back, in seconds. */
  unlockSeconds: bigint;
  /** The chain's time at the block these were read at, in seconds since 1970. */
  chainTime: bigint;
};

export async function readQueueTiming(client: PublicClient, vault: Address): Promise<QueueTiming> {
  const block = await client.getBlock();
  if (block.number == null) throw new Error('The latest block came back without a number.');
  const at = { address: vault, abi: stakedRailAbi, blockNumber: block.number } as const;
  const [
    deployTime,
    snapshotInterval,
    epochLength,
    currentEpoch,
    freeAssets,
    queueTail,
    paid,
    stakedAssets,
    unlockingAssets,
    staking,
  ] = await Promise.all([
    client.readContract({ ...at, functionName: 'STAKING_DEPLOY_TIME' }),
    client.readContract({ ...at, functionName: 'SNAPSHOT_INTERVAL' }),
    client.readContract({ ...at, functionName: 'EPOCH_LENGTH_IN_SNAPSHOT_INTERVALS' }),
    client.readContract({ ...at, functionName: 'currentEpoch' }),
    client.readContract({ ...at, functionName: 'stakeableRail' }),
    client.readContract({ ...at, functionName: 'withdrawalQueueTail' }),
    client.readContract({ ...at, functionName: 'paidWithdrawalsCumulative' }),
    client.readContract({ ...at, functionName: 'activeStakedRail' }),
    client.readContract({ ...at, functionName: 'unlockingRail' }),
    client.readContract({ ...at, functionName: 'STAKING' }),
  ]);
  const unlockSeconds = await client.readContract({
    address: staking,
    abi: railgunStakingAbi,
    functionName: 'STAKE_LOCKTIME',
    blockNumber: block.number,
  });
  const epochSeconds = snapshotInterval * epochLength;
  return {
    nextEpochStartsAt: deployTime + (currentEpoch + 1n) * epochSeconds,
    epochSeconds,
    freeAssets,
    owedToQueue: queueTail - paid,
    stakedAssets,
    unlockingAssets,
    unlockSeconds,
    chainTime: block.timestamp,
  };
}
