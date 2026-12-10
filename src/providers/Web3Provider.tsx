import { ReactNode } from 'react';

import { devnetWalletConnectors } from '@/devnet/devnetWallet';
import { QueryClientProvider } from '@tanstack/react-query';
import { ConnectKitProvider, getDefaultConfig } from 'connectkit';
import { WagmiProvider, createConfig, http } from 'wagmi';
import { hardhat, mainnet, sepolia } from 'wagmi/chains';

import { envVar } from '@/constants/environment';

import { queryClient } from '@/lib/queryClient';

// The local chain is offered in development and whenever the app is built for it (the browser end-to-end tests).
const showHardhat = import.meta.env.MODE === 'development' || envVar.chainId === hardhat.id;
const alchemyApiKey = import.meta.env.VITE_ALCHEMY_API_KEY;

const alchemyMainnet = `https://eth-mainnet.g.alchemy.com/v2/${alchemyApiKey}`;
const alchemySepolia = `https://eth-sepolia.g.alchemy.com/v2/${alchemyApiKey}`;

const wagmiConfig: Pick<Parameters<typeof createConfig>[0], 'chains' | 'transports'> = showHardhat
  ? {
      chains: [mainnet, sepolia, hardhat],
      transports: {
        [hardhat.id]: http(envVar.localRpcUrl),
        [sepolia.id]: http(alchemySepolia),
        [mainnet.id]: http(alchemyMainnet),
      },
    }
  : {
      chains: [mainnet, sepolia],
      transports: {
        [sepolia.id]: http(alchemySepolia),
        [mainnet.id]: http(alchemyMainnet),
      },
    };

const defaultConfig = getDefaultConfig({
  appName: 'DiversiFi',
  appDescription: 'Tokenized assets for DiversiFi-ing your portfolio',
  appUrl: 'https://app.diversifi.tech',
  walletConnectProjectId: envVar.walletConnectProjectId || '',
  ...wagmiConfig,
});

const config = createConfig({
  ...defaultConfig,
  // The devnet wallet, in a devnet build with VITE_DEVNET_WALLET=true only (devnet/devnetWallet.ts).
  connectors: [...devnetWalletConnectors(), ...(defaultConfig.connectors ?? [])],
});

/**
 * Connects the wallet straight onto the app's network. ConnectKit otherwise asks the wallet to switch to the first
 * configured chain, mainnet, as it connects, which the devnet wallet refuses, since it only knows the devnet; on mainnet
 * builds the first chain already is the app's.
 */
const connectKitOptions = { initialChainId: envVar.chainId };

export default function Web3Provider({ children }: { children: ReactNode }) {
  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <ConnectKitProvider options={connectKitOptions}>{children}</ConnectKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
