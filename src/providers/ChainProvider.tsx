import { useEffect } from 'react';

import { useChainId, useSwitchChain } from 'wagmi';

import { envVar } from '@/constants/environment';

import { ChainContext } from './chainContext';

const DEFAULT_CHAIN_ID = envVar.chainId;

export const ChainProvider = ({ children }: { children: React.ReactNode }) => {
  const chainId = useChainId();
  const { chains: supportedChains, switchChain } = useSwitchChain();

  useEffect(() => {
    if (chainId !== DEFAULT_CHAIN_ID) {
      switchChain({ chainId: DEFAULT_CHAIN_ID });
    }
  }, [chainId, supportedChains, switchChain]);

  return (
    <ChainContext.Provider value={{ chain: chainId, supportedChains, switchChain }}>
      {children}
    </ChainContext.Provider>
  );
};
