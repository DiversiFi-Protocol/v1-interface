import { usePublicClient } from 'wagmi';

import { chain } from '@/constants/chain';
import type { VaultEntry } from '@/constants/vaults';

import type { VaultOverview } from '@/lib/vaults/overview';
import type { VaultStepContext } from '@/lib/vaults/steps';

/** The context every step of this vault is built in, or null until the vault and wallet read. */
export function useStepContext(entry: VaultEntry, vault: VaultOverview): VaultStepContext | null {
  const client = usePublicClient({ chainId: chain.id });
  if (vault.wallet == null) return null;
  return {
    vault: entry.address,
    kind: entry.kind,
    account: vault.wallet.account,
    client,
    shareSymbol: vault.symbol,
    assetSymbol: vault.assetSymbol,
  };
}
