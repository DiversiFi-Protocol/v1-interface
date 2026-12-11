import { useQuery } from '@tanstack/react-query';
import {
  type Abi,
  type Address,
  decodeFunctionData,
  erc20Abi,
  getAbiItem,
  type Hex,
  isAddressEqual,
  keccak256,
  parseEventLogs,
  toHex,
  zeroAddress,
} from 'viem';
import { usePublicClient } from 'wagmi';

import { freezeListAbi } from '@/abi/freezeList';
import { indexTokenAbi } from '@/abi/indexToken';
import { reserveManagerAbi } from '@/abi/reserveManager';
import { savingsVaultAbi } from '@/abi/savingsVault';
import { TIMELOCK_DONE_TIMESTAMP, timelockControllerAbi } from '@/abi/timelockController';
import { chain } from '@/constants/chain';
import { RESERVE_MANAGER_ADDRESS, TIMELOCK_ADDRESS } from '@/constants/contracts';
import { FUNDS, PRIMARY_FUND } from '@/constants/funds';
import { POLL_INTERVAL_MS } from '@/constants/polling';
import { INDEX_TOKEN } from '@/constants/tokens';

import { asLogs, browserLogScanCache, scanLogs } from '@/lib/vaults/logScan';

const CALL_SCHEDULED = getAbiItem({ abi: timelockControllerAbi, name: 'CallScheduled' });

const Q96 = 1n << 96n;

/** The `FreezeList`'s `ADMIN_ROLE`, which writes its never-freeze list. */
const FREEZE_LIST_ADMIN_ROLE = keccak256(toHex('ADMIN_ROLE'));

/**
 * The reserve manager's `ReserveMath.calcCompoundingFeeRate`: the mint fee an admin sets, a share
 * of the coins paid in, as the share of the DFiUSD minted that the Mint form shows.
 */
const compoundingFeeQ96 = (feeQ96: bigint) => (feeQ96 << 96n) / (Q96 - feeQ96);

/** One asset's target weight in the basket, now and after the change. */
export type TargetChange = {
  asset: Address;
  symbol?: string;
  /** The weight now, at 0.88 fixed point; undefined when the asset is not in the basket now. */
  currentQ88?: bigint;
  /** The weight after the change; undefined when the change leaves the asset out of the basket. */
  newQ88?: bigint;
};

/**
 * A protocol contract the app knows: DFiUSD, the reserve manager, or a fund's portfolio manager or
 * savings vault (`fundVault` names the fund). These are what the deploy, and governance for a later
 * fund, put on the never-freeze list, which since contracts 7ad1adb is the only thing that stops a
 * freezer freezing them.
 */
export type ProtocolContract =
  | { role: 'index-token' | 'reserve-manager'; address: Address }
  | { role: 'portfolio-manager' | 'savings-vault'; address: Address; fundVault: Address };

/** Every protocol contract on this chain, shared ones first, then each fund's in `FUNDS` order. */
const protocolContracts = (): ProtocolContract[] => [
  { role: 'index-token', address: INDEX_TOKEN.address },
  { role: 'reserve-manager', address: RESERVE_MANAGER_ADDRESS },
  ...FUNDS.flatMap((fund): ProtocolContract[] => [
    { role: 'portfolio-manager', address: fund.portfolioManager, fundVault: fund.savingsVault },
    { role: 'savings-vault', address: fund.savingsVault, fundVault: fund.savingsVault },
  ]),
];

const protocolContractAt = (account: Address) =>
  protocolContracts().find((contract) => isAddressEqual(contract.address, account));

/**
 * What one scheduled call would change, decoded. The mint fee is its compounding form, a share of
 * the DFiUSD minted, as the Mint form shows it; the burn fee is as set, as the Burn form shows it.
 */
export type PendingChangeDetail =
  | { kind: 'mint-fee' | 'burn-fee'; currentFeeQ96?: bigint; newFeeQ96: bigint }
  | { kind: 'basket-targets'; targets: TargetChange[] }
  | { kind: 'basket-eligibility'; asset: Address; symbol?: string; eligible: boolean }
  | {
      kind: 'deposit-fee' | 'withdraw-fee' | 'management-fee';
      vault: Address;
      currentBps?: number;
      newBps: number;
    }
  /**
   * An account put on (`listed`) or taken off the never-freeze list of a freeze list DFiUSD or a
   * fund's vault reads now, or will read once a waiting repoint runs. `protocolContract` is set when the account is one; `listedNow` is
   * whether it is on the list today, undefined when that did not read.
   */
  | {
      kind: 'never-freeze';
      freezeList: Address;
      account: Address;
      protocolContract?: ProtocolContract;
      listed: boolean;
      listedNow?: boolean;
    }
  /** The admin role of a watched freeze list granted to `account`, which can then write its never-freeze list at once. */
  | { kind: 'freeze-list-admin'; freezeList: Address; account: Address }
  /**
   * DFiUSD or a fund's savings vault pointed at another freeze list, whose own never-freeze list
   * then decides which accounts can be frozen on that token. `unprotected` lists the protocol
   * contracts that list does not carry, undefined when it did not read.
   */
  | {
      kind: 'freeze-list-repoint';
      token: ProtocolContract;
      newFreezeList: Address;
      unprotected?: ProtocolContract[];
    };

export type PendingChange = PendingChangeDetail & {
  /** The timelock operation it belongs to. */
  operationId: Hex;
  /** When the timelock lets it be executed, in chain seconds. */
  readyAt: bigint;
};

export type PendingChanges = {
  changes: PendingChange[];
  /** The latest block's time, which `readyAt` is compared with. */
  chainTime: bigint;
  /** False when part of the timelock's history did not read, so a change may be missing. */
  complete: boolean;
};

type Read = <T>(call: {
  address: Address;
  abi: Abi;
  functionName: string;
  args?: readonly unknown[];
}) => Promise<T | undefined>;

/**
 * DFiUSD or a fund's vault pointed at `newFreezeList`: which protocol contracts that list's
 * never-freeze list leaves out, or undefined when any of it did not read.
 */
const repointChange = async (
  token: ProtocolContract,
  newFreezeList: Address,
  read: Read
): Promise<PendingChangeDetail> => {
  const contracts = protocolContracts();
  const listed = await Promise.all(
    contracts.map((contract) =>
      read<boolean>({
        address: newFreezeList,
        abi: freezeListAbi as Abi,
        functionName: 'isNeverFreeze',
        args: [contract.address],
      })
    )
  );
  return {
    kind: 'freeze-list-repoint',
    token,
    newFreezeList,
    unprotected: listed.some((each) => each == null)
      ? undefined
      : contracts.filter((_, index) => listed[index] === false),
  };
};

/** A call on a watched freeze list: a never-freeze change or a grant of the list's admin role. */
const decodeFreezeListChange = async (
  target: Address,
  data: Hex,
  read: Read
): Promise<PendingChangeDetail | undefined> => {
  let decoded;
  try {
    decoded = decodeFunctionData({ abi: freezeListAbi, data });
  } catch {
    return undefined;
  }
  switch (decoded.functionName) {
    case 'setNeverFreeze': {
      const [account, listed] = decoded.args;
      return {
        kind: 'never-freeze',
        freezeList: target,
        account,
        protocolContract: protocolContractAt(account),
        listed,
        listedNow: await read<boolean>({
          address: target,
          abi: freezeListAbi as Abi,
          functionName: 'isNeverFreeze',
          args: [account],
        }),
      };
    }
    case 'grantRole': {
      const [role, account] = decoded.args;
      return role === FREEZE_LIST_ADMIN_ROLE
        ? { kind: 'freeze-list-admin', freezeList: target, account }
        : undefined;
    }
    default:
      return undefined;
  }
};

/**
 * The freeze list a scheduled `setFreezeList` on DFiUSD or a fund's vault points it at, or
 * undefined for any other call.
 */
const repointTarget = (target: Address, data: Hex): Address | undefined => {
  const abi = isAddressEqual(target, INDEX_TOKEN.address)
    ? indexTokenAbi
    : FUNDS.some((fund) => isAddressEqual(fund.savingsVault, target))
      ? savingsVaultAbi
      : undefined;
  if (abi == null) return undefined;
  try {
    const decoded = decodeFunctionData({ abi: abi as Abi, data });
    return decoded.functionName === 'setFreezeList' ? (decoded.args?.[0] as Address) : undefined;
  } catch {
    return undefined;
  }
};

/**
 * Decodes one scheduled call, or undefined when it is not a basket, fee or freeze-protection
 * change. `freezeLists` are the freeze lists DFiUSD and every fund's vault read now, and every
 * list a waiting `setFreezeList` points one of them at.
 */
const decodeChange = async (
  target: Address,
  data: Hex,
  read: Read,
  freezeLists: readonly Address[]
): Promise<PendingChangeDetail | undefined> => {
  if (freezeLists.some((list) => isAddressEqual(list, target))) {
    const freezeListChange = await decodeFreezeListChange(target, data, read);
    if (freezeListChange != null) return freezeListChange;
  }

  if (isAddressEqual(target, INDEX_TOKEN.address)) {
    const newFreezeList = repointTarget(target, data);
    return newFreezeList == null
      ? undefined
      : repointChange({ role: 'index-token', address: target }, newFreezeList, read);
  }

  if (RESERVE_MANAGER_ADDRESS != null && isAddressEqual(target, RESERVE_MANAGER_ADDRESS)) {
    let decoded;
    try {
      decoded = decodeFunctionData({ abi: reserveManagerAbi, data });
    } catch {
      return undefined;
    }
    const reserveRead = <T>(functionName: string, args?: readonly unknown[]) =>
      read<T>({ address: target, abi: reserveManagerAbi as Abi, functionName, args });
    const symbolOf = (asset: Address) =>
      read<string>({ address: asset, abi: erc20Abi as Abi, functionName: 'symbol' });
    switch (decoded.functionName) {
      case 'setMintFeeQ96': {
        const [newFeeQ96] = decoded.args;
        // At or above the whole, the setter's cap refuses it, so it can never take effect.
        if (newFeeQ96 >= Q96) return undefined;
        return {
          kind: 'mint-fee',
          currentFeeQ96: await reserveRead<bigint>('getCompoundingMintFeeQ96'),
          newFeeQ96: compoundingFeeQ96(newFeeQ96),
        };
      }
      case 'setBurnFeeQ96':
        return {
          kind: 'burn-fee',
          currentFeeQ96: await reserveRead<bigint>('getBurnFeeQ96'),
          newFeeQ96: decoded.args[0],
        };
      case 'setIsEligibleBasketAsset': {
        const [asset, eligible] = decoded.args;
        return { kind: 'basket-eligibility', asset, symbol: await symbolOf(asset), eligible };
      }
      case 'setTargetAssetParams': {
        const next = decoded.args[0];
        const current =
          (await reserveRead<readonly { assetAddress: Address; targetAllocationQ88: bigint }[]>(
            'getTargetAssetParams'
          )) ?? [];
        // The call replaces the whole list: an asset left out of it leaves the basket.
        const assets = [
          ...next.map((entry) => entry.assetAddress),
          ...current
            .map((entry) => entry.assetAddress)
            .filter((asset) => !next.some((entry) => isAddressEqual(entry.assetAddress, asset))),
        ];
        const targets = await Promise.all(
          assets.map(async (asset) => ({
            asset,
            symbol: await symbolOf(asset),
            currentQ88: current.find((entry) => isAddressEqual(entry.assetAddress, asset))
              ?.targetAllocationQ88,
            newQ88: next.find((entry) => isAddressEqual(entry.assetAddress, asset))
              ?.targetAllocationQ88,
          }))
        );
        return { kind: 'basket-targets', targets };
      }
      default:
        return undefined;
    }
  }

  const fund = FUNDS.find((each) => isAddressEqual(each.savingsVault, target));
  if (fund == null) return undefined;
  let decoded;
  try {
    decoded = decodeFunctionData({ abi: savingsVaultAbi, data });
  } catch {
    return undefined;
  }
  const vaultRead = (functionName: string) =>
    read<number>({ address: target, abi: savingsVaultAbi as Abi, functionName });
  switch (decoded.functionName) {
    case 'setDepositFeeBps':
      return {
        kind: 'deposit-fee',
        vault: fund.savingsVault,
        currentBps: await vaultRead('depositFeeBps'),
        newBps: decoded.args[0],
      };
    case 'setWithdrawFeeBps':
      return {
        kind: 'withdraw-fee',
        vault: fund.savingsVault,
        currentBps: await vaultRead('withdrawFeeBps'),
        newBps: decoded.args[0],
      };
    case 'setManagementFee':
      return {
        kind: 'management-fee',
        vault: fund.savingsVault,
        currentBps: await vaultRead('managementFeeBps'),
        newBps: decoded.args[1],
      };
    case 'setFreezeList':
      return repointChange(
        { role: 'savings-vault', address: fund.savingsVault, fundVault: fund.savingsVault },
        decoded.args[0],
        read
      );
    default:
      return undefined;
  }
};

/**
 * The basket and fee changes waiting in the governance timelock (Stephen's decision F12,
 * 2026-10-16): every call scheduled on the timelock that changes the reserve basket's target
 * weights or eligible assets, the mint or burn fee, or a savings fund's deposit, exit or
 * management fee, and has been neither executed nor cancelled, each with the time from which it
 * can take effect.
 *
 * Also every such call that changes what protects the protocol contracts from a freeze: a change
 * to the never-freeze list of a freeze list DFiUSD or a fund's vault reads, or will read once a
 * waiting repoint runs, a grant of that list's admin role (which writes the never-freeze list with no wait), or DFiUSD or a vault pointed at
 * another freeze list. Since contracts 7ad1adb the never-freeze list is the only thing that stops a
 * freezer freezing DFiUSD, the reserve manager or a fund's manager or vault, and a frozen one could
 * close the exit for every holder, so taking one off the list is shown before it can happen.
 *
 * The timelock keeps no list of its operations, so they are found in its `CallScheduled` logs
 * with the app's chunked, remembered scan, and each one's state is its `getTimestamp(id)`. The
 * figures now are read beside each change, so it can say what changes from what.
 *
 * Only where the app knows the timelock (`TIMELOCK_ADDRESS`, the local chain today); elsewhere it
 * answers nothing.
 *
 * Plain version: changes to fees, to the mix of coins behind DFiUSD and to the list of contracts
 * nobody may freeze have to wait in a public waiting room before they happen. This reads the
 * waiting room, so the app can tell you what is about to change and when.
 */
export function usePendingChanges() {
  const client = usePublicClient({ chainId: chain.id });
  const timelock = TIMELOCK_ADDRESS;
  const deploymentBlock = PRIMARY_FUND?.deploymentBlock ?? 0n;

  return useQuery({
    queryKey: ['pendingGovernanceChanges', chain.id, timelock, deploymentBlock.toString()],
    enabled: client != null && timelock != null,
    refetchInterval: POLL_INTERVAL_MS.background,
    staleTime: POLL_INTERVAL_MS.background,
    queryFn: async ({ signal }): Promise<PendingChanges> => {
      if (client == null || timelock == null) throw new Error('usePendingChanges: no timelock');
      const head = await client.getBlock({ blockTag: 'latest' });
      if (head.number == null || head.hash == null)
        throw new Error('The latest block did not read');
      const found = await scanLogs({
        key: `timelockScheduled:${chain.id}:${timelock.toLowerCase()}:${deploymentBlock}`,
        deploymentBlock,
        head: { number: head.number, hash: head.hash },
        query: (fromBlock, toBlock) =>
          client.getLogs({ address: timelock, event: CALL_SCHEDULED, fromBlock, toBlock }),
        blockHashAt: (blockNumber) =>
          client.getBlock({ blockNumber }).then(
            (block) => block.hash ?? undefined,
            () => undefined
          ),
        cache: browserLogScanCache,
        signal,
      });
      // A cancelled operation scheduled again logs its calls again under the same id and index.
      const scheduled = [
        ...new Map(
          parseEventLogs({
            abi: timelockControllerAbi,
            eventName: 'CallScheduled',
            logs: asLogs(found.logs),
          }).map((log) => [`${log.args.id}:${log.args.index}`, log])
        ).values(),
      ];

      // Every read at the head, so the figures now and the waiting list are of one moment.
      const read: Read = <T>(call: Parameters<Read>[0]) =>
        client
          .readContract({ ...call, blockNumber: head.number } as Parameters<
            typeof client.readContract
          >[0])
          .then(
            (value) => value as T,
            () => undefined
          );

      const operationIds = [...new Set(scheduled.map((log) => log.args.id))];
      const readyTimes = await Promise.all(
        operationIds.map((id) =>
          read<bigint>({
            address: timelock,
            abi: timelockControllerAbi as Abi,
            functionName: 'getTimestamp',
            args: [id],
          })
        )
      );
      const waiting = new Map(
        operationIds.flatMap((id, index) => {
          const readyAt = readyTimes[index];
          // 0: never scheduled or cancelled; 1: executed; unread: not shown, and `complete` is false.
          return readyAt != null && readyAt > TIMELOCK_DONE_TIMESTAMP ? [[id, readyAt]] : [];
        })
      );

      const waitingCalls = scheduled.filter((log) => waiting.has(log.args.id));

      /*
       * The freeze lists watched, read only when something is waiting: DFiUSD's and every fund
       * vault's, which can differ once one is repointed, and zero on a token that gave freezing up,
       * and every list a waiting repoint points one at, whose never-freeze list then takes over.
       * One in force that did not read could hide a never-freeze change, so it leaves `complete`
       * false.
       */
      const tokenFreezeLists =
        waiting.size === 0
          ? []
          : await Promise.all(
              [INDEX_TOKEN.address, ...FUNDS.map((fund) => fund.savingsVault)].map((token) =>
                read<Address>({
                  address: token,
                  abi: indexTokenAbi as Abi,
                  functionName: 'freezeList',
                })
              )
            );
      const freezeLists = [
        ...tokenFreezeLists,
        ...waitingCalls.map((log) => repointTarget(log.args.target, log.args.data)),
      ].filter((list): list is Address => list != null && !isAddressEqual(list, zeroAddress));

      const changes = (
        await Promise.all(
          waitingCalls.map(async (log) => {
            const detail = await decodeChange(log.args.target, log.args.data, read, freezeLists);
            return detail == null
              ? undefined
              : {
                  ...detail,
                  operationId: log.args.id,
                  readyAt: waiting.get(log.args.id) as bigint,
                };
          })
        )
      ).filter((change): change is PendingChange => change != null);
      changes.sort((a, b) => (a.readyAt === b.readyAt ? 0 : a.readyAt < b.readyAt ? -1 : 1));

      return {
        changes,
        chainTime: head.timestamp,
        complete:
          found.complete &&
          readyTimes.every((readyAt) => readyAt != null) &&
          tokenFreezeLists.every((list) => list != null),
      };
    },
  });
}
