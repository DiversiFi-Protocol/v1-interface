import { type Address, isAddressEqual } from 'viem';

import { TIMELOCK_ADDRESS } from '@/constants/contracts';

import type { PendingChange, ProtocolContract } from '@/hooks/Governance/usePendingChanges';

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

/**
 * Whether a change belongs on a page: the reserve pages show every change to the basket, the mint
 * and burn fees and the freeze protection; a savings page shows its own fund's fees and any freeze
 * change that could reach its exit, which is one about DFiUSD, the reserve manager, its own manager
 * or vault, or the admin role that writes the never-freeze list.
 */
export const belongsOn = (change: PendingChange, scope: 'reserves' | { savingsVault: Address }) => {
  const reachesFund = (contract: ProtocolContract | undefined) => {
    if (contract == null) return false;
    // DFiUSD and the reserve manager are every fund's; a fund's own carry `fundVault`.
    if (!('fundVault' in contract)) return true;
    return scope !== 'reserves' && isAddressEqual(contract.fundVault, scope.savingsVault);
  };
  switch (change.kind) {
    case 'mint-fee':
    case 'burn-fee':
    case 'basket-targets':
    case 'basket-eligibility':
      return scope === 'reserves';
    case 'deposit-fee':
    case 'withdraw-fee':
    case 'management-fee':
      return scope !== 'reserves' && isAddressEqual(change.vault, scope.savingsVault);
    case 'never-freeze':
      return scope === 'reserves' || reachesFund(change.protocolContract);
    case 'freeze-list-admin':
      return true;
    case 'freeze-list-repoint':
      return scope === 'reserves' || reachesFund(change.token);
  }
};
