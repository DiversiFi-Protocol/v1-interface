import { Address, zeroAddress } from 'viem';
import { hardhat, mainnet, sepolia } from 'viem/chains';

import { chainId } from '@/constants/chain';
import { RESERVE_MANAGER_AVAILABLE } from '@/constants/contracts';
import { LOCAL_DEPLOYMENT } from '@/constants/localDeployment';

export type SupportedAsset = {
  address: Address;
  symbol: string;
  decimals: number;
};

const ALL_SUPPORTED_RESERVE_ASSETS: Record<number, SupportedAsset[]> = {
  [mainnet.id]: [
    {
      address: '0x6B175474E89094C44Da98b954EedeAC495271d0F',
      symbol: 'DAI',
      decimals: 18,
    },
    {
      address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      symbol: 'USDC',
      decimals: 6,
    },
    {
      address: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
      symbol: 'USDT',
      decimals: 6,
    },
    {
      address: '0xdC035D45d973E3EC169d2276DDab16f1e407384F',
      symbol: 'USDS',
      decimals: 18,
    },
    {
      address: '0x40D16FC0246aD3160Ccc09B8D0D3A2cD28aE6C2f',
      symbol: 'GHO',
      decimals: 18,
    },
    {
      address: '0xc5f0f7b66764F6ec8C8Dff7BA683102295E16409',
      symbol: 'FDUSD',
      decimals: 18,
    },
    {
      address: '0xCAcd6fd266aF91b8AeD52aCCc382b4e165586E29',
      symbol: 'frxUSD',
      decimals: 18,
    },
  ],
  [sepolia.id]: [
    {
      address: '0xa814D1722125151c1BcD363E79a60d59BFb8F53e',
      symbol: 'TK0',
      decimals: 18,
    },
    {
      address: '0x1537e0CD1eAC6Dc732d0847139d9eACAEc323Db0',
      symbol: 'TK1',
      decimals: 20,
    },
    {
      address: '0x8E9c43c72ab3a49Fdd242e5BB44B337e94979dd1',
      symbol: 'TK2',
      decimals: 6,
    },
    // {
    //   address: '0xbe2Ad83eAa604721AC467390dd86bEB86E1DF3Bd',
    //   symbol: 'TK3',
    //   decimals: 18,
    // },
  ],
  // The local chain's basket is read from its reserve manager while the app runs (`useReserveAssets`), because it
  // can change on chain after the app was built.
  [hardhat.id]: [],
};

/** The basket fixed at build time, on Ethereum and Sepolia; empty on the local chain, whose basket is read live. */
export const SUPPORTED_RESERVE_ASSETS = ALL_SUPPORTED_RESERVE_ASSETS[chainId];

const BACKED_TOKENS: Record<number, SupportedAsset> = {
  [mainnet.id]: {
    address: '0xDF100b8ABd3cd41fC5cC1236AD7c6629A901AfBf',
    decimals: 18,
    symbol: 'DFiUSD',
  },
  [sepolia.id]: {
    address: '0xDF100b8ABd3cd41fC5cC1236AD7c6629A901AfBf',
    decimals: 18,
    symbol: 'DFiUSD',
  },
  // From the deployment record; the zero address on a local build without one, where nothing reads it.
  [hardhat.id]: {
    address: LOCAL_DEPLOYMENT?.indexToken ?? zeroAddress,
    decimals: 18,
    symbol: 'DFiUSD',
  },
};

export const BACKED_TOKEN = BACKED_TOKENS[chainId];

/**
 * DiversiFi's index tokens on this network, each worth a dollar: what the account total counts beside the listed
 * vaults (`useAccountHoldings`). Empty where the network has no DFiUSD.
 */
export const INDEX_TOKENS: readonly SupportedAsset[] = RESERVE_MANAGER_AVAILABLE
  ? [BACKED_TOKEN]
  : [];

export const ALL_SUPPORTED_TOKENS = [...SUPPORTED_RESERVE_ASSETS, BACKED_TOKEN];
export const NORMALIZED_ASSET_DECIMALS = 18;

/** DFiUSD under the name the code ported from v2-interface gives it. */
export const INDEX_TOKEN = BACKED_TOKEN;
/** The decimals every scaled reserve and vault figure is in, as v2-interface names it. */
export const DECIMAL_SCALE = NORMALIZED_ASSET_DECIMALS;
