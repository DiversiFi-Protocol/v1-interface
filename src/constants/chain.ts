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
 * The block explorer the app links transactions, addresses and token balances to: the network's own, because a
 * contract at the same address on two networks opens the wrong one on another network's explorer. Null on the local
 * chain, which has none.
 */
export const EXPLORER_URL: string | null = chain.blockExplorers?.default.url ?? null;

/**
 * What the app calls each network: `label` in the top bar and the menu, `inSentence` in "DFiUSD is on Ethereum
 * mainnet", and `switchTo` on the button that moves a wallet there. Every network states its own, so none can be shown
 * under another's name.
 */
const NETWORK_NAMES: Record<
  typeof chainId,
  { label: string; inSentence: string; switchTo: string }
> = {
  [mainnet.id]: { label: 'ETHEREUM', inSentence: 'Ethereum mainnet', switchTo: 'Ethereum' },
  [sepolia.id]: { label: 'SEPOLIA', inSentence: 'Sepolia testnet', switchTo: 'Sepolia' },
  [hardhat.id]: { label: 'DEVNET', inSentence: 'the DiversiFi devnet', switchTo: 'the devnet' },
};

export const {
  label: NETWORK_LABEL,
  inSentence: NETWORK_SENTENCE_NAME,
  switchTo: NETWORK_SWITCH_NAME,
} = NETWORK_NAMES[chainId];
