import { Chain } from 'viem';
import { hardhat, mainnet, sepolia } from 'viem/chains';

import { envVar } from './environment';

export const chainId: 1 | 31337 | 11155111 = envVar.chainId;

export const chain: Chain = {
  [mainnet.id]: mainnet,
  [sepolia.id]: sepolia,
  [hardhat.id]: hardhat,
}[chainId];

/**
 * The block explorer the app links transactions, addresses and token balances to, or null on the local chain, which
 * has none. Etherscan on both public networks, as the app has always linked them.
 */
export const EXPLORER_URL: string | null = chainId === hardhat.id ? null : 'https://etherscan.io';

/** The app network's name in a sentence: "DFiUSD is on Ethereum mainnet". */
export const NETWORK_SENTENCE_NAME =
  chainId === hardhat.id ? 'the DiversiFi devnet' : 'Ethereum mainnet';
