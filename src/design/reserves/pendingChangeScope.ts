import { isAddressEqual } from 'viem';

import { TIMELOCK_ADDRESS } from '@/constants/contracts';

import type { PendingChange } from '@/hooks/Governance/usePendingChanges';

/** Whether a change would leave a protocol contract open to a freeze once it runs. */
export const opensAFreeze = (change: PendingChange) => {
  switch (change.kind) {
    case 'never-freeze':
      return !change.listed && change.protocolContract != null && change.listedNow !== false;
    case 'freeze-list-admin':
      return TIMELOCK_ADDRESS == null || !isAddressEqual(change.account, TIMELOCK_ADDRESS);
    case 'freeze-list-repoint':
      return change.unprotected == null || change.unprotected.length > 0;
    default:
      return false;
  }
};

/** Whether a change is the reserve page's to show: every change except a savings fund's own fees. */
export const isReserveChange = ({ kind }: PendingChange) =>
  kind !== 'deposit-fee' && kind !== 'withdraw-fee' && kind !== 'management-fee';
