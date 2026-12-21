// Ported from v2-interface (src/lib/miscVaults/overview.ts), with names shortened and a lens's share price preferred.
import { type Address, erc20Abi, isAddressEqual, type PublicClient } from 'viem';

import { usdPrimeLensAbi } from '@/abi/usdPrimeLens';
import type { VaultEntry } from '@/constants/vaults';

import { VAULT_ADAPTERS } from './adapters';

/**
 * A listed vault as the chain describes it: its share token's name, symbol and decimals, its
 * asset's symbol and decimals, how much of the asset it holds and what one share is worth in it,
 * and, with a wallet, that wallet's shares and asset balance. Nothing here is taken from the list
 * except the address, the kind, the description and the lens, where a vault with one of its own states its share price.
 *
 * Plain version: everything the vault card shows, asked from the vault and its tokens.
 */
export type VaultOverview = {
  entry: VaultEntry;
  shareToken: Address;
  /** The vault is its own share token (plain ERC-4626), rather than naming one in `share()`. */
  shareIsVault: boolean;
  name: string;
  symbol: string;
  shareDecimals: number;
  asset: Address;
  assetSymbol: string;
  assetDecimals: number;
  /** Everything the vault holds or is owed for its holders, in the asset's smallest unit. */
  totalAssets: bigint;
  /** What one whole share converts to now, in the asset's smallest unit. */
  assetsPerShare: bigint;
  wallet?: {
    account: Address;
    shares: bigint;
    /** What those shares convert to now, in the asset's smallest unit. */
    sharesInAssets: bigint;
    assetBalance: bigint;
    /** The asset the wallet has approved the vault to take. */
    assetAllowance: bigint;
    /** An instant vault only: the most asset it lets the wallet withdraw now (ERC-4626 `maxWithdraw`). */
    maxWithdrawAssets?: bigint;
  };
};

/** The vault has no contract at its address on this chain: a list from another chain, or a typo. */
export class NoVaultContractError extends Error {
  constructor(vault: Address) {
    super(`There is no contract at ${vault} on this network.`);
    this.name = 'NoVaultContractError';
  }
}

export async function readVaultOverview({
  client,
  entry,
  lens,
  account,
  blockNumber,
}: {
  client: PublicClient;
  entry: VaultEntry;
  /** The vault's own lens, which has been asked for its vault (`findOwnLens`). */
  lens?: Address;
  account?: Address;
  /** One block for every read, so the figures agree with each other. */
  blockNumber: bigint;
}): Promise<VaultOverview> {
  const vault = entry.address;
  const code = await client.getCode({ address: vault, blockNumber });
  if (code == null || code === '0x') throw new NoVaultContractError(vault);

  const adapter = VAULT_ADAPTERS[entry.kind];
  const { asset, shareToken } = await adapter.readTokenAddresses(client, vault, blockNumber);
  const token = (address: Address) =>
    ({
      name: () =>
        client.readContract({ address, abi: erc20Abi, functionName: 'name', blockNumber }),
      symbol: () =>
        client.readContract({ address, abi: erc20Abi, functionName: 'symbol', blockNumber }),
      decimals: () =>
        client.readContract({ address, abi: erc20Abi, functionName: 'decimals', blockNumber }),
      balanceOf: (owner: Address) =>
        client.readContract({
          address,
          abi: erc20Abi,
          functionName: 'balanceOf',
          args: [owner],
          blockNumber,
        }),
    }) as const;

  const [name, symbol, shareDecimals, assetSymbol, assetDecimals, totalAssets] = await Promise.all([
    token(shareToken).name(),
    token(shareToken).symbol(),
    token(shareToken).decimals(),
    token(asset).symbol(),
    token(asset).decimals(),
    client.readContract({
      address: vault,
      abi: adapter.abi,
      functionName: 'totalAssets',
      blockNumber,
    }) as Promise<bigint>,
  ]);
  const convertToAssets = (shares: bigint) =>
    client.readContract({
      address: vault,
      abi: adapter.abi,
      functionName: 'convertToAssets',
      args: [shares],
      blockNumber,
    }) as Promise<bigint>;
  const convertOneShare = () => convertToAssets(10n ** BigInt(shareDecimals));
  // The lens states the price as assets per whole share scaled by 1e18.
  const assetsPerShare =
    lens == null
      ? await convertOneShare()
      : await client
          .readContract({
            address: lens,
            abi: usdPrimeLensAbi,
            functionName: 'sharePrice',
            blockNumber,
          })
          .then(
            (sharePriceWad) => (sharePriceWad * 10n ** BigInt(assetDecimals)) / 10n ** 18n,
            convertOneShare
          );

  let wallet: VaultOverview['wallet'];
  if (account != null) {
    const [shares, assetBalance, assetAllowance, maxWithdrawAssets] = await Promise.all([
      token(shareToken).balanceOf(account),
      token(asset).balanceOf(account),
      client.readContract({
        address: asset,
        abi: erc20Abi,
        functionName: 'allowance',
        args: [account, vault],
        blockNumber,
      }),
      entry.kind === 'erc4626'
        ? (client.readContract({
            address: vault,
            abi: adapter.abi,
            functionName: 'maxWithdraw',
            args: [account],
            blockNumber,
          }) as Promise<bigint>)
        : undefined,
    ]);
    wallet = {
      account,
      shares,
      sharesInAssets: shares === 0n ? 0n : await convertToAssets(shares),
      assetBalance,
      assetAllowance,
      maxWithdrawAssets,
    };
  }

  return {
    entry,
    shareToken,
    shareIsVault: isAddressEqual(shareToken, vault),
    name,
    symbol,
    shareDecimals,
    asset,
    assetSymbol,
    assetDecimals,
    totalAssets,
    assetsPerShare,
    wallet,
  };
}
