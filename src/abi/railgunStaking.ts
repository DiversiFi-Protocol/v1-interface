/**
 * Railgun's `Staking` contract, as stRAIL stakes into it (sblevins/lst
 * `src/interfaces/IRailgunStaking.sol`, taken from main at 97a4f67): only the lock time the Vaults
 * page reads, found through stRAIL's `STAKING()`.
 *
 * Written by hand from that build's ABI, not generated, and copied from v2-interface's `abi/railgunStaking.ts`.
 *
 * `STAKE_LOCKTIME()` is how long an unlocked stake waits before its RAIL can be claimed back, in
 * seconds (30 days on mainnet). A stRAIL withdrawal larger than the vault's free RAIL waits for that.
 *
 * Plain version: how long Railgun keeps staked RAIL locked after the vault asks for it back.
 */
export const railgunStakingAbi = [
  {
    type: 'function',
    name: 'STAKE_LOCKTIME',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
] as const;
