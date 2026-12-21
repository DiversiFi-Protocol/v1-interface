import type { ReactNode } from 'react';

import type { Address } from 'viem';

import type { GovernanceHolder } from '@/hooks/Governance/roleHolders';
import {
  type DfiusdFreezeGovernance,
  useDfiusdGovernance,
} from '@/hooks/Governance/useDfiusdGovernance';

import InfoTip from '../InfoTip';
import AddressLink from './AddressLink';
import { describeDelay } from './formats';
import s from './reserves.module.css';

/** One account in a role group, with an optional short note beside its address. */
type RoleMember = { account: Address; note?: ReactNode };

/** One role: what it can do, and every account that holds it. */
type RoleGroupSpec = { kind: string; title: string; can: ReactNode; members: RoleMember[] };

function RoleGroup({ group }: { group: RoleGroupSpec }) {
  return (
    <li data-testid="dfiusd-governance-role-group" data-role={group.kind}>
      <div className={s.labelRow}>
        <strong>{group.title}</strong>
        <InfoTip
          label={`what the ${group.title.toLowerCase()} can do`}
          testId={`governance-${group.kind}-info`}
        >
          {group.can}
        </InfoTip>
      </div>
      <ul className={s.members}>
        {group.members.map(({ account, note }) => (
          <li
            key={account}
            data-testid="dfiusd-governance-role"
            data-role={group.kind}
            data-account={account.toLowerCase()}
          >
            <AddressLink address={account} label={`${group.title.toLowerCase()} address`} />
            {note != null && <span className="dim">{note}</span>}
          </li>
        ))}
      </ul>
    </li>
  );
}

const NoHolder = ({ testId, children }: { testId: string; children: ReactNode }) => (
  <li className="dim" data-testid={testId}>
    {children}
  </li>
);

/*
 * What each role can do, checked against the contracts' `ReserveManagerV2`, `FreezableToken` and
 * `FreezeList`, `docs/reference/tokens-and-roles.md` ("The token wiring, the freeze power, and the
 * roles" and "No rebasing, no on-chain migration, and where each role sits") and `docs/litepaper.md`
 * "Tokens and Roles" and "Giving Up the Freeze Power".
 */

/*
 * The reserve manager's `ADMIN_ROLE`: the two fees (each capped below 1%), basket eligibility, the
 * borrowing funds (approval, fixed leverage, draw limit) and the reserve floor, the treasury and
 * `sweepSurplus`, `setAllowUnsafeBurn`, the allocator and maintainer roles, and DFiUSD's
 * `setFreezeList` and `disableFreezing`.
 */
const GOVERNANCE_CAN =
  'Sets DFiUSD’s fees, basket coins and which savings funds may borrow from the reserves, and can mint surplus to the treasury.';

/* `setTargetAssetParams`, which refuses any coin `setIsEligibleBasketAsset` has not approved. */
const ALLOCATOR_CAN = 'Sets the target share of each coin in DFiUSD’s basket.';

/* `setIsMintEnabled`, `setIsSwapEnabled` and `setMaxReserves`; `burn` reads none of them. */
const MAINTAINER_CAN =
  'Can switch minting or the swap off and set the reserve ceiling, but can never stop burns.';

/* The list's own `ADMIN_ROLE`: administers `FREEZER_ROLE` and writes `setNeverFreeze`. */
const FREEZE_ADMIN_CAN =
  'Appoints the freezers and keeps the list of accounts that can never be frozen.';

/*
 * `setFrozen`: a freeze stops transfers and burns out of the account on every token pointed at the
 * list, and never what it receives; a fund's shares stop selling and exiting only while they point
 * at the same list.
 */
const freezerCan = (freeze: Extract<DfiusdFreezeGovernance, { kind: 'list' }>) => {
  const { fundSharesFollowing, fundCount } = freeze;
  const shares =
    fundCount > 0 && fundSharesFollowing === fundCount
      ? ', or sell or exit its savings shares'
      : fundSharesFollowing > 0
        ? `, or sell or exit its shares in ${fundSharesFollowing} of the ${fundCount} savings funds`
        : '';
  return `Can freeze an account so it cannot send, burn or deposit DFiUSD${shares}.`;
};

const GOVERNANCE_ROWS: GovernanceRowNames = {
  account: { kind: 'governance-admin', title: 'Governance admin' },
  timelock: { kind: 'governance-timelock', title: 'Governance timelock' },
};
const ALLOCATOR_ROWS: GovernanceRowNames = {
  account: { kind: 'allocator', title: 'Allocator' },
  timelock: { kind: 'allocator-timelock', title: 'Allocator' },
};
const FREEZE_ADMIN_ROWS: GovernanceRowNames = {
  account: { kind: 'freeze-admin', title: 'Freeze list admin' },
  timelock: { kind: 'freeze-admin-timelock', title: 'Freeze list admin' },
};

/** The `data-role` and title of the groups a governance role's holders are listed in. */
type GovernanceRowNames = {
  /** Holders with no timelock in front of them. */
  account: { kind: string; title: string };
  /** Holders that are timelocks. */
  timelock: { kind: string; title: string };
};

/**
 * A governance-style role's groups: its plain accounts, noted as acting at once, then its timelocks,
 * each noted with its exact delay, then every account that schedules a timelock's changes, named as
 * the governance multisig where it has contract code. `proposersSeen` carries the proposers already
 * listed in the same panel, so a timelock holding several roles lists its proposers once.
 */
function governanceGroups({
  holders,
  names,
  can,
  proposersSeen,
}: {
  holders: GovernanceHolder[];
  names: GovernanceRowNames;
  can: ReactNode;
  proposersSeen: Set<string>;
}): RoleGroupSpec[] {
  const accounts = holders.filter((holder) => holder.kind === 'account');
  const timelocks = holders.flatMap((holder) => (holder.kind === 'timelock' ? [holder] : []));
  const groups: RoleGroupSpec[] = [];
  if (accounts.length > 0) {
    groups.push({
      ...names.account,
      can,
      members: accounts.map(({ account }) => ({ account, note: 'acts at once' })),
    });
  }
  if (timelocks.length > 0) {
    groups.push({
      ...names.timelock,
      can,
      members: timelocks.map((timelock) => ({
        account: timelock.account,
        note: (
          <>
            waits{' '}
            <strong
              data-testid="dfiusd-governance-delay"
              data-seconds={timelock.delaySeconds.toString()}
            >
              {describeDelay(timelock.delaySeconds)}
            </strong>
          </>
        ),
      })),
    });
  }
  const multisigs: RoleMember[] = [];
  const proposers: RoleMember[] = [];
  for (const timelock of timelocks) {
    for (const proposer of timelock.proposers) {
      const key = proposer.account.toLowerCase();
      if (proposersSeen.has(key)) continue;
      proposersSeen.add(key);
      if (proposer.isContract) multisigs.push({ account: proposer.account });
      else proposers.push({ account: proposer.account, note: 'single key' });
    }
  }
  const PROPOSER_CAN = 'Schedules governance changes on the timelock.';
  if (multisigs.length > 0) {
    groups.push({
      kind: 'governance-proposer',
      title: 'Governance multisig',
      can: PROPOSER_CAN,
      members: multisigs,
    });
  }
  if (proposers.length > 0) {
    groups.push({
      kind: 'governance-proposer',
      title: 'Governance proposer',
      can: PROPOSER_CAN,
      members: proposers,
    });
  }
  return groups;
}

/**
 * Who runs DFiUSD, folded at the foot of the reserve page: the reserve manager's governance, allocator and maintainer,
 * and the admin and freezers of the freeze list DFiUSD follows, read from the chain. v2 only.
 */
export default function WhoRunsDfiusd() {
  const { data, isError } = useDfiusdGovernance();

  const proposersSeen = new Set<string>();
  const groupsOf = (holders: GovernanceHolder[], names: GovernanceRowNames, can: string) =>
    governanceGroups({ holders, names, can, proposersSeen });
  const rows = (groups: RoleGroupSpec[]) =>
    groups.map((group) => <RoleGroup key={`${group.kind}:${group.title}`} group={group} />);

  return (
    <details className={s.fold} data-testid="dfiusd-governance-section">
      <summary>
        <h2 className={s.panelTitle}>Who runs DFiUSD</h2>
      </summary>
      <div data-testid="dfiusd-governance">
        {data == null ? (
          <p className={s.note}>
            {isError ? 'Couldn’t load who runs DFiUSD. Retrying.' : 'Loading who runs DFiUSD.'}
          </p>
        ) : (
          <>
            <ul className={s.roles}>
              {rows(groupsOf(data.governance, GOVERNANCE_ROWS, GOVERNANCE_CAN))}
              {data.governance.length === 0 && (
                <NoHolder testId="dfiusd-governance-no-governance">
                  No governance account, so DFiUSD’s rules can no longer change.
                </NoHolder>
              )}
              {rows(groupsOf(data.allocators, ALLOCATOR_ROWS, ALLOCATOR_CAN))}
              {data.allocators.length === 0 && (
                <NoHolder testId="dfiusd-governance-no-allocator">
                  No allocator, so the basket’s targets can’t change until governance appoints one.
                </NoHolder>
              )}
              {data.maintainers.length > 0 &&
                rows([
                  {
                    kind: 'maintainer',
                    title: 'Maintainer',
                    can: MAINTAINER_CAN,
                    members: data.maintainers.map((account) => ({ account })),
                  },
                ])}
              {data.maintainers.length === 0 && (
                <NoHolder testId="dfiusd-governance-no-maintainer">
                  No maintainer, so nobody can quickly switch minting or the swap off.
                </NoHolder>
              )}
              {data.freeze.kind === 'disabled' ? (
                <NoHolder testId="dfiusd-governance-freezing-disabled">
                  DFiUSD’s freeze power has been given up for good.
                </NoHolder>
              ) : (
                <>
                  {rows(groupsOf(data.freeze.admins, FREEZE_ADMIN_ROWS, FREEZE_ADMIN_CAN))}
                  {data.freeze.admins.length === 0 && (
                    <NoHolder testId="dfiusd-governance-no-freeze-admin">
                      No freeze list admin, so the freezers can no longer change.
                    </NoHolder>
                  )}
                  {data.freeze.freezers.length > 0 &&
                    rows([
                      {
                        kind: 'freezer',
                        title: 'Freezer',
                        can: freezerCan(data.freeze),
                        members: data.freeze.freezers.map((account) => ({ account })),
                      },
                    ])}
                  {data.freeze.freezers.length === 0 && (
                    <NoHolder testId="dfiusd-governance-no-freezer">
                      No freezer, so nobody can freeze a DFiUSD holder.
                    </NoHolder>
                  )}
                </>
              )}
            </ul>
            {!data.complete && (
              <p className={s.note}>Some roles didn’t load, so an account may be missing.</p>
            )}
          </>
        )}
      </div>
    </details>
  );
}
