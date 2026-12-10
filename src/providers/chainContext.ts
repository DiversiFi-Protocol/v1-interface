import { createContext, useContext } from 'react';

import type { Chain } from 'viem';

/** The app's chain state, from ChainProvider; kept apart so the provider file exports only components. */
export type ChainContextType = {
  chain: number;
  supportedChains: readonly Chain[];
  switchChain: ({ chainId }: { chainId: number }) => void;
};

export const ChainContext = createContext<ChainContextType | undefined>(undefined);

export const useChainLocal = () => {
  const context = useContext(ChainContext);
  if (!context) {
    throw new Error('useChainLocal must be used within a ChainProvider');
  }

  return context;
};
