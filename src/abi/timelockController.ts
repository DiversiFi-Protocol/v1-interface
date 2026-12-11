import { parseAbi } from 'viem';

/**
 * The part of OpenZeppelin's `TimelockController` this app reads: the event every scheduled call
 * emits and the view that says whether an operation is still waiting, for the scheduled changes;
 * and the delay and the roles, for who governs a fund and DFiUSD (`roleHolders.ts`).
 *
 * Not generated: the timelock is OpenZeppelin's own contract, deployed by the contracts' deploy
 * scripts but not built from the contracts repository's sources, so `scripts/sync-abis.mjs` has no
 * artifact of it to read. Every item here is part of OpenZeppelin's stable interface.
 *
 * `getTimestamp(id)` answers 0 for an operation never scheduled or since cancelled, 1 for one
 * already executed, and otherwise the time from which it may be executed. `getMinDelay()` is the
 * wait every operation scheduled now must sit out, in seconds. `PROPOSER_ROLE` schedules operations
 * and `EXECUTOR_ROLE` carries them out once they are ready; the roles are OpenZeppelin
 * `AccessControl` roles, which cannot be listed, so their holders are found in `RoleGranted` logs
 * and confirmed with `hasRole`.
 *
 * Plain version: the timelock is the waiting room every governance change passes through. This is
 * how the app reads which changes are waiting, when each can happen, how long the wait is and who
 * may put a change in the waiting room.
 */
export const timelockControllerAbi = parseAbi([
  'event CallScheduled(bytes32 indexed id, uint256 indexed index, address target, uint256 value, bytes data, bytes32 predecessor, uint256 delay)',
  'event RoleGranted(bytes32 indexed role, address indexed account, address indexed sender)',
  'function getTimestamp(bytes32 id) view returns (uint256)',
  'function getMinDelay() view returns (uint256)',
  'function hasRole(bytes32 role, address account) view returns (bool)',
  'function PROPOSER_ROLE() view returns (bytes32)',
  'function EXECUTOR_ROLE() view returns (bytes32)',
]);

/** `getTimestamp`'s answer for an operation that has been executed. */
export const TIMELOCK_DONE_TIMESTAMP = 1n;
