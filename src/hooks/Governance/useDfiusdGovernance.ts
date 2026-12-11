import { useQuery } from '@tanstack/react-query';
import { type Abi, type Address, type Hex, isAddressEqual, zeroAddress } from 'viem';
import { usePublicClient } from 'wagmi';

import { freezeListAbi } from '@/abi/freezeList';
import { indexTokenAbi } from '@/abi/indexToken';
import { reserveManagerAbi } from '@/abi/reserveManager';
import { chain } from '@/constants/chain';
import {
  DEPLOY_BLOCK,
  RESERVE_MANAGER_ADDRESS,
  RESERVE_MANAGER_IS_V2,
} from '@/constants/contracts';
import { FUNDS } from '@/constants/funds';
import { POLL_INTERVAL_MS } from '@/constants/polling';

import {
  createRoleReader,
  type GovernanceHolder,
  readGovernanceHolder,
  roleHoldersNow,
} from '@/hooks/Governance/roleHolders';

/** DFiUSD's freeze list and the accounts that run it, or why there is none. */
export type DfiusdFreezeGovernance =
  /** `disableFreezing` was called on DFiUSD: `freezeList()` is zero, for good. */
  | { kind: 'disabled' }
  | {
      kind: 'list';
      /** `freezeList()` on DFiUSD now. */
      address: Address;
      /** Every account holding the list's `ADMIN_ROLE` now, in the order it was first granted. */
      admins: GovernanceHolder[];
      /** Every account holding the list's `FREEZER_ROLE` now, in the order it was first granted. */
      freezers: Address[];
      /** How many of the savings funds' share tokens point at the same list now. */
      fundSharesFollowing: number;
      /** How many savings funds this app lists. */
      fundCount: number;
    };

export type DfiusdGovernance = {
  /** Every account holding the reserve manager's `ADMIN_ROLE` now, in the order it was first granted. */
  governance: GovernanceHolder[];
  /**
   * Every account holding its `ALLOCATOR_ROLE` now, in the order it was first granted, read like a
   * governance holder: the deploy leaves the role with the governance timelock.
   */
  allocators: GovernanceHolder[];
  /** Every account holding its `MAINTAINER_ROLE` now, in the order it was first granted. */
  maintainers: Address[];
  freeze: DfiusdFreezeGovernance;
  /** False when part of a role history did not read, so a holder may be missing. */
  complete: boolean;
};

/*
 * Where the role scans start: the deploy's recorded start block (`DEPLOY_BLOCK`), which the reserve
 * manager, DFiUSD's freeze list and the timelock cannot predate. No fund's deployment block can serve,
 * because all three predate the first fund. Genesis when the deployment record carries no start
 * block, which is exact on the local chain.
 */
const SCAN_START_BLOCK = DEPLOY_BLOCK;

/**
 * Who runs DFiUSD, read from the chain (Stephen's ruling of 2026-10-21 on the fund-facts question
 * Q2, matching "Who runs this fund"): the accounts holding the reserve manager's `ADMIN_ROLE`,
 * `ALLOCATOR_ROLE` and `MAINTAINER_ROLE` now, and the `ADMIN_ROLE` and `FREEZER_ROLE` holders of the
 * `FreezeList` DFiUSD points at now (`freezeList()`, read off the token the reserve manager names in
 * `getIndexToken()`), with how many savings funds' shares point at the same list. A governance holder
 * that answers `getMinDelay()` is read as a timelock, with its delay and the accounts that schedule
 * its changes, exactly as for a fund (`readGovernanceHolder`).
 *
 * Roles cannot be listed on the chain, so every account a role was ever granted to is found in that
 * contract's `RoleGranted` logs and kept only while `hasRole` still answers true at the latest block.
 *
 * Plain version: the app looks up, on the chain, which accounts hold DFiUSD's governance, basket
 * weight, maintainer and freeze keys right now, and how long governance's changes must wait.
 */
export function useDfiusdGovernance() {
  const client = usePublicClient({ chainId: chain.id });
  const fundVaults = FUNDS.map((fund) => fund.savingsVault);

  return useQuery({
    queryKey: ['dfiusdGovernance', chain.id, RESERVE_MANAGER_ADDRESS, fundVaults],
    enabled: client != null && RESERVE_MANAGER_IS_V2,
    refetchInterval: POLL_INTERVAL_MS.background,
    staleTime: POLL_INTERVAL_MS.background,
    queryFn: async ({ signal }): Promise<DfiusdGovernance> => {
      if (client == null) throw new Error('useDfiusdGovernance ran without a client');
      const reserveManager = RESERVE_MANAGER_ADDRESS;
      const reader = await createRoleReader(client, signal);
      const readManager = <T>(functionName: string) =>
        reader.read<T>({ address: reserveManager, abi: reserveManagerAbi as Abi, functionName });

      const [{ grants, scan: managerScan }, adminRole, allocatorRole, maintainerRole, indexToken] =
        await Promise.all([
          reader.scanGrants(reserveManager, SCAN_START_BLOCK),
          readManager<Hex>('ADMIN_ROLE'),
          readManager<Hex>('ALLOCATOR_ROLE'),
          readManager<Hex>('MAINTAINER_ROLE'),
          readManager<Address>('getIndexToken'),
        ]);
      const freezeListOf = (token: Address) =>
        reader.read<Address>({
          address: token,
          abi: indexTokenAbi as Abi,
          functionName: 'freezeList',
        });

      const [admins, allocatorAccounts, maintainers, freezeList] = await Promise.all([
        roleHoldersNow(reader, reserveManager, grants, adminRole),
        roleHoldersNow(reader, reserveManager, grants, allocatorRole),
        roleHoldersNow(reader, reserveManager, grants, maintainerRole),
        freezeListOf(indexToken),
      ]);
      const [governance, allocators] = await Promise.all(
        [admins, allocatorAccounts].map((accounts) =>
          Promise.all(
            accounts.map((account) => readGovernanceHolder(reader, account, SCAN_START_BLOCK))
          )
        )
      );
      const scans = [managerScan, ...[...governance, ...allocators].flatMap(({ scans }) => scans)];

      let freeze: DfiusdFreezeGovernance = { kind: 'disabled' };
      if (!isAddressEqual(freezeList, zeroAddress)) {
        const readList = <T>(functionName: string) =>
          reader.read<T>({ address: freezeList, abi: freezeListAbi as Abi, functionName });
        const [{ grants: listGrants, scan: listScan }, listAdminRole, freezerRole, fundLists] =
          await Promise.all([
            reader.scanGrants(freezeList, SCAN_START_BLOCK),
            readList<Hex>('ADMIN_ROLE'),
            readList<Hex>('FREEZER_ROLE'),
            Promise.all(fundVaults.map(freezeListOf)),
          ]);
        const [listAdmins, freezers] = await Promise.all([
          roleHoldersNow(reader, freezeList, listGrants, listAdminRole),
          roleHoldersNow(reader, freezeList, listGrants, freezerRole),
        ]);
        const listGovernance = await Promise.all(
          listAdmins.map((account) => readGovernanceHolder(reader, account, SCAN_START_BLOCK))
        );
        scans.push(listScan, ...listGovernance.flatMap(({ scans }) => scans));
        freeze = {
          kind: 'list',
          address: freezeList,
          admins: listGovernance.map(({ holder }) => holder),
          freezers,
          fundSharesFollowing: fundLists.filter((list) => isAddressEqual(list, freezeList)).length,
          fundCount: fundVaults.length,
        };
      }

      return {
        governance: governance.map(({ holder }) => holder),
        allocators: allocators.map(({ holder }) => holder),
        maintainers,
        freeze,
        complete: scans.every((scan) => scan.complete),
      };
    },
  });
}
