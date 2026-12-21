import { createContext, useContext, useEffect, useRef } from 'react';

/** Lets a page hear that the shell's wallet button disconnected the wallet. */
export type WalletButtonDisconnectListeners = Set<() => void>;

export const WalletButtonDisconnectContext = createContext<WalletButtonDisconnectListeners | null>(
  null
);

/**
 * Calls `onDisconnect` after the shell's wallet button disconnects the wallet, for a page that keeps per-wallet state
 * (the swap screen's half-finished review). The latest `onDisconnect` is the one called.
 */
export function useOnWalletButtonDisconnect(onDisconnect: () => void) {
  const listeners = useContext(WalletButtonDisconnectContext);
  const latest = useRef(onDisconnect);
  latest.current = onDisconnect;
  useEffect(() => {
    if (listeners == null) return;
    const listener = () => latest.current();
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [listeners]);
}
