import { useAccount, useSwitchChain } from 'wagmi';

import { chain } from '@/constants/chain';

/** Whether the connected wallet is on another network than the app's, and a way to switch it. */
export function useWalletNetwork() {
  const { isConnected, chainId } = useAccount();
  const { switchChain, isPending } = useSwitchChain();
  return {
    isWrongNetwork: isConnected && chainId !== chain.id,
    isSwitching: isPending,
    appChainName: chain.name,
    switchToAppChain: () => switchChain({ chainId: chain.id }),
  };
}
