import { useCallback } from 'react';

import type { WalletClient } from 'viem';
import { useWalletClient } from 'wagmi';

import { useJurisdictionStanding } from '@/hooks/useJurisdictionStanding';

import { checkedWallet } from '@/lib/transacting/checkedWallet';
import {
  refusalAtRest,
  refusalBeforeSend,
  type TransactingRefusal,
} from '@/lib/transacting/refusals';

/**
 * The connected wallet, for sending: the one place the app takes it from, which the lint rule in `eslint.config.js`
 * holds. An account gets it only when it passes every rule in `lib/transacting/refusals.ts`, and the wallet it gets
 * checks them again before each request it passes on. A caller that gets no wallet has only to stop: a high-risk
 * wallet's notice is `ComplianceProvider`'s, which disconnects it, and the buttons that send say what is wrong with
 * the visitor's place.
 *
 * Plain version: a button asks here for the wallet. If the account may not transact, it gets none and nothing is sent.
 */
export function useTransactingWallet(): {
  /** Whether a wallet is connected that is not refused already, so a button that sends may be pressed. */
  isWalletReady: boolean;
  /** Why the account, or anyone where the visitor is, is refused, where the page knows it before anything is asked. */
  refusal: TransactingRefusal | undefined;
  /** The wallet, able to send, or undefined when the account was refused or none is connected. */
  requestWallet: () => Promise<WalletClient | undefined>;
} {
  const { data: wallet } = useWalletClient();
  // `refusalAtRest` reads the place itself; this renders the caller again when a later answer changes it.
  useJurisdictionStanding();

  const requestWallet = useCallback(async () => {
    if (wallet == null || (await refusalBeforeSend(wallet.account.address)) != null) {
      return undefined;
    }
    return checkedWallet(wallet, refusalBeforeSend);
  }, [wallet]);

  const account = wallet?.account.address;
  const refusal = refusalAtRest(account);
  return { isWalletReady: account != null && refusal == null, refusal, requestWallet };
}
