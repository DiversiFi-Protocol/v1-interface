import type { Abi, Address, PublicClient } from 'viem';

import { usdPrimeVaultAbi } from '@/abi/usdPrimeVault';
import type { VaultKind } from '@/constants/vaults';

/**
 * One adapter per vault kind: how the app finds a vault's asset and share token, and the ABI its common reads
 * (`totalAssets`, `convertToAssets`) are checked with. Ported from v2-interface's `lib/miscVaults/adapters.ts`, keeping
 * its shape so a new kind is one more entry here; only the `usd-prime` kind is listed today.
 *
 * Plain version: each kind of vault is entered and left in its own way. This says, for each kind, which coin it holds
 * and which token stands for a share of it.
 */

export type VaultTokenAddresses = {
  /** The token deposited and paid back out. */
  asset: Address;
  /** The token a holder's shares are a balance of: the vault itself, or a separate token. */
  shareToken: Address;
};

export type VaultAdapter = {
  kind: VaultKind;
  /** A few words for the card, about how money goes in and out. */
  label: string;
  /** One plain sentence saying the same at more length. */
  explanation: string;
  abi: Abi;
  readTokenAddresses: (
    client: PublicClient,
    vault: Address,
    blockNumber?: bigint
  ) => Promise<VaultTokenAddresses>;
};

export const VAULT_ADAPTERS: Record<VaultKind, VaultAdapter> = {
  'usd-prime': {
    kind: 'usd-prime',
    label: 'Request, then claim',
    explanation:
      'Deposits and withdrawals wait in a queue until DiversiFi settles them, and you then claim them.',
    abi: usdPrimeVaultAbi as unknown as Abi,
    readTokenAddresses: async (client, vault, blockNumber) => {
      const [asset, shareToken] = await Promise.all([
        client.readContract({
          address: vault,
          abi: usdPrimeVaultAbi,
          functionName: 'asset',
          blockNumber,
        }),
        client.readContract({
          address: vault,
          abi: usdPrimeVaultAbi,
          functionName: 'share',
          blockNumber,
        }),
      ]);
      return { asset, shareToken };
    },
  },
};
