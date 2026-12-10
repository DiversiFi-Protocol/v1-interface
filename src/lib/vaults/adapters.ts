import {
  type Abi,
  type Address,
  BaseError,
  ContractFunctionRevertedError,
  ContractFunctionZeroDataError,
  type PublicClient,
} from 'viem';

import { erc7540VaultAbi } from '@/abi/erc7540Vault';
import { stakedRailAbi } from '@/abi/stakedRail';
import { usdPrimeVaultAbi } from '@/abi/usdPrimeVault';
import type { VaultKind } from '@/constants/vaults';

/**
 * One adapter per vault kind: how the app finds a vault's asset and share token, and the ABI its common reads
 * (`totalAssets`, `convertToAssets`) and quotes are checked with. What a holder can do differs by kind: its calls are
 * built in `kindSteps.ts` and `usdPrimeSteps.ts`, and its requests read in `requests.ts` and `usdPrime.ts`; nothing
 * there or here is written for one particular vault. Ported from v2-interface's `lib/miscVaults/adapters.ts`.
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

/**
 * Whether a failed call is the contract saying no (a revert, or no data at all because it has no such function), as
 * opposed to the call not getting through.
 */
export const isContractAnswer = (error: unknown) =>
  error instanceof BaseError &&
  error.walk(
    (cause) =>
      cause instanceof ContractFunctionRevertedError ||
      cause instanceof ContractFunctionZeroDataError
  ) != null;

/**
 * The share token of an ERC-4626 or ERC-7540 vault: the one its ERC-7575 `share()` names, or the vault itself when it
 * has no such view. A node that did not answer is an error, never a guess that the vault is its own share token.
 */
const shareTokenOf = async (
  client: PublicClient,
  vault: Address,
  blockNumber?: bigint
): Promise<Address> => {
  try {
    return await client.readContract({
      address: vault,
      abi: erc7540VaultAbi,
      functionName: 'share',
      blockNumber,
    });
  } catch (error) {
    if (isContractAnswer(error)) return vault;
    throw error;
  }
};

const standardVaultTokens = async (client: PublicClient, vault: Address, blockNumber?: bigint) => {
  const [asset, shareToken] = await Promise.all([
    client.readContract({
      address: vault,
      abi: erc7540VaultAbi,
      functionName: 'asset',
      blockNumber,
    }),
    shareTokenOf(client, vault, blockNumber),
  ]);
  return { asset, shareToken };
};

export const VAULT_ADAPTERS: Record<VaultKind, VaultAdapter> = {
  erc4626: {
    kind: 'erc4626',
    label: 'Deposit and withdraw at once',
    explanation: 'Deposit and withdraw at any time.',
    abi: erc7540VaultAbi as unknown as Abi,
    readTokenAddresses: standardVaultTokens,
  },
  erc7540: {
    kind: 'erc7540',
    label: 'Request, then claim',
    explanation: 'Deposits and withdrawals settle later, and you then claim them.',
    abi: erc7540VaultAbi as unknown as Abi,
    readTokenAddresses: standardVaultTokens,
  },
  'queued-withdrawal': {
    kind: 'queued-withdrawal',
    label: 'Instant deposit, queued withdrawal',
    explanation: 'Deposits are instant, and withdrawals wait in a queue before you claim them.',
    abi: stakedRailAbi as unknown as Abi,
    readTokenAddresses: async (client, vault, blockNumber) => ({
      asset: await client.readContract({
        address: vault,
        abi: stakedRailAbi,
        functionName: 'RAIL',
        blockNumber,
      }),
      shareToken: vault,
    }),
  },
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
