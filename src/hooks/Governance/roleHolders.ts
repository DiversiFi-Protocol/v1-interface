import {
  type Abi,
  type Address,
  type Hex,
  isAddressEqual,
  parseAbi,
  parseEventLogs,
  type PublicClient,
  zeroAddress,
} from 'viem';

import { timelockControllerAbi } from '@/abi/timelockController';
import { chain } from '@/constants/chain';

import { isContractAnswer } from '@/lib/contractReverts';
import { asLogs, browserLogScanCache, type LogScanResult, scanLogs } from '@/lib/vaults/logScan';

/*
 * OpenZeppelin `AccessControl`'s own surface, the same on every role store this app reads: the
 * portfolio managers, the reserve manager, the `FreezeList` and the governance timelock.
 */
const accessControlAbi = parseAbi([
  'event RoleGranted(bytes32 indexed role, address indexed account, address indexed sender)',
  'function hasRole(bytes32 role, address account) view returns (bool)',
]);
const [ROLE_GRANTED] = accessControlAbi;

/** An account that schedules the timelock's operations, and whether it also carries them out. */
export type TimelockProposer = {
  account: Address;
  /** Whether it holds `EXECUTOR_ROLE` too, so it carries out what it scheduled. */
  executes: boolean;
  /** Whether the account has contract code: false for a single-key account. */
  isContract: boolean;
};

/** One holder of a governance role: a governance timelock, or any other account. */
export type GovernanceHolder =
  | { kind: 'account'; account: Address }
  | {
      kind: 'timelock';
      account: Address;
      /** `getMinDelay()`: the wait every change scheduled now must sit out, in seconds. */
      delaySeconds: bigint;
      proposers: TimelockProposer[];
      /** Whether `EXECUTOR_ROLE` is open to anyone, which OpenZeppelin spells as `address(0)`. */
      executionOpen: boolean;
    };

/** One `RoleGranted` record: the role and the account it was granted to. */
export type RoleGrant = { role: Hex; account: Address };

/**
 * Reads at one block, the latest when the reader was made, so every holder a panel lists is a
 * holder at the same moment, and the chunked, remembered `RoleGranted` scans up to that block.
 */
export type RoleReader = {
  client: PublicClient;
  read: <T>(call: {
    address: Address;
    abi: Abi;
    functionName: string;
    args?: readonly unknown[];
  }) => Promise<T>;
  /** Every `RoleGranted` record `address` emitted from `fromBlock` to the reader's block. */
  scanGrants: (
    address: Address,
    fromBlock: bigint
  ) => Promise<{ grants: RoleGrant[]; scan: LogScanResult }>;
  /** The accounts among `candidates` that hold `role` on `address` at the reader's block. */
  holdersNow: (address: Address, role: Hex, candidates: Address[]) => Promise<Address[]>;
  /** The account's code at the reader's block is not empty. */
  hasCode: (account: Address) => Promise<boolean>;
};

/** A reader at the latest block. */
export async function createRoleReader(
  client: PublicClient,
  signal: AbortSignal
): Promise<RoleReader> {
  const head = await client.getBlock({ blockTag: 'latest' });
  if (head.number == null || head.hash == null) throw new Error('The latest block did not read');
  const headRef = { number: head.number, hash: head.hash };
  const blockHashAt = (blockNumber: bigint) =>
    client.getBlock({ blockNumber }).then(
      (block) => block.hash ?? undefined,
      () => undefined
    );

  const read: RoleReader['read'] = (call) =>
    client.readContract({ ...call, blockNumber: head.number } as Parameters<
      typeof client.readContract
    >[0]) as Promise<never>;

  return {
    client,
    read,
    scanGrants: async (address, fromBlock) => {
      const scan = await scanLogs({
        key: `roleGranted:${chain.id}:${address.toLowerCase()}:${fromBlock}`,
        deploymentBlock: fromBlock,
        head: headRef,
        query: (from, to) =>
          client.getLogs({ address, event: ROLE_GRANTED, fromBlock: from, toBlock: to }),
        blockHashAt,
        cache: browserLogScanCache,
        signal,
      });
      // Each grantee is asked about at the reader's block, so a grant on a block since replaced adds no holder.
      const grants = parseEventLogs({
        abi: accessControlAbi,
        eventName: 'RoleGranted',
        logs: asLogs([...scan.logs, ...scan.unverified]),
      }).map((log) => ({ role: log.args.role, account: log.args.account }));
      return { grants, scan };
    },
    holdersNow: async (address, role, candidates) => {
      const holds = await Promise.all(
        candidates.map((account) =>
          read<boolean>({
            address,
            abi: accessControlAbi,
            functionName: 'hasRole',
            args: [role, account],
          })
        )
      );
      return candidates.filter((_, index) => holds[index]);
    },
    hasCode: async (account) => {
      const code = await client.getCode({ address: account, blockNumber: head.number });
      return code != null && code !== '0x';
    },
  };
}

/** Each account a role was ever granted to in `grants`, once, in the order of its first grant. */
export const grantees = (grants: readonly RoleGrant[], role: Hex): Address[] => {
  const accounts: Address[] = [];
  for (const grant of grants) {
    if (grant.role !== role) continue;
    if (accounts.some((account) => isAddressEqual(account, grant.account))) continue;
    accounts.push(grant.account);
  }
  return accounts;
};

/**
 * The accounts holding `role` on `address` now, in the order each was first granted it: every
 * account its `RoleGranted` records name for the role, kept only while `hasRole` still answers true,
 * which leaves out every revoked or renounced one. Roles cannot be listed on the chain, which is why
 * the records are read.
 */
export const roleHoldersNow = (
  reader: RoleReader,
  address: Address,
  grants: readonly RoleGrant[],
  role: Hex
) => reader.holdersNow(address, role, grantees(grants, role));

/**
 * One governance role holder as a timelock or a plain account. An account is a timelock when it
 * answers `getMinDelay()`; its delay, the accounts holding its `PROPOSER_ROLE` (found in its own
 * `RoleGranted` records from `timelockScanStart`, which no grant of its may predate), which of them
 * also execute, and whether anyone may execute, are read with it.
 *
 * Plain version: if the account in charge is a timelock, this reads how long its wait is and who
 * can put a change into it.
 */
export async function readGovernanceHolder(
  reader: RoleReader,
  account: Address,
  timelockScanStart: bigint
): Promise<{ holder: GovernanceHolder; scans: LogScanResult[] }> {
  // Only an account that itself answers with no delay (a revert or no data) is not a timelock.
  const delaySeconds = await reader
    .read<bigint>({
      address: account,
      abi: timelockControllerAbi as Abi,
      functionName: 'getMinDelay',
    })
    .catch((error: unknown) => {
      if (isContractAnswer(error)) return undefined;
      throw error;
    });
  if (delaySeconds == null) return { holder: { kind: 'account', account }, scans: [] };

  const [{ grants, scan }, proposerRole, executorRole] = await Promise.all([
    reader.scanGrants(account, timelockScanStart),
    reader.read<Hex>({
      address: account,
      abi: timelockControllerAbi as Abi,
      functionName: 'PROPOSER_ROLE',
    }),
    reader.read<Hex>({
      address: account,
      abi: timelockControllerAbi as Abi,
      functionName: 'EXECUTOR_ROLE',
    }),
  ]);
  const proposerAccounts = await roleHoldersNow(reader, account, grants, proposerRole);
  const [executes, isContract, executionOpen] = await Promise.all([
    reader.holdersNow(account, executorRole, proposerAccounts),
    Promise.all(proposerAccounts.map((proposer) => reader.hasCode(proposer))),
    reader.holdersNow(account, executorRole, [zeroAddress]).then((open) => open.length > 0),
  ]);
  return {
    holder: {
      kind: 'timelock',
      account,
      delaySeconds,
      proposers: proposerAccounts.map((proposer, index) => ({
        account: proposer,
        executes: executes.some((executor) => isAddressEqual(executor, proposer)),
        isContract: isContract[index],
      })),
      executionOpen,
    },
    scans: [scan],
  };
}
