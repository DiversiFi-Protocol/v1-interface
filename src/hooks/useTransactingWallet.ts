import { useCallback } from 'react';

import type { Address, WalletClient } from 'viem';
import { useSignMessage, useWalletClient } from 'wagmi';

import { useJurisdictionStanding } from '@/hooks/useJurisdictionStanding';

import { termsMessage } from '@/lib/terms/termsMessage';
import { checkedWallet } from '@/lib/transacting/checkedWallet';
import {
  refusalAtRest,
  refusalBeforeSend,
  type TransactingRefusal,
} from '@/lib/transacting/refusals';
import { openTermsRequest } from '@/lib/transacting/termsRequest';

/**
 * The connected wallet, for sending: the one place the app takes it from, which the lint rule in `eslint.config.js`
 * holds. An account gets it only when it passes every rule in `lib/transacting/refusals.ts`, and the wallet it gets
 * checks them again before each request it passes on. A caller that gets no wallet has only to stop: a high-risk
 * wallet's notice is `ComplianceProvider`'s, which disconnects it, and the buttons that send say what is wrong with
 * the visitor's place.
 *
 * Plain version: a button asks here for the wallet. If the account hasn't accepted the current terms, the window that
 * asks for a signature opens instead, and nothing is sent.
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
  const { signMessageAsync } = useSignMessage();

  const refuse = useCallback(
    async (account: Address) => {
      const refusal = await refusalBeforeSend(account);
      if (refusal?.reason === 'terms-not-signed') {
        openTermsRequest({
          account,
          standing: refusal.standing,
          signTerms: () => signMessageAsync({ account, message: termsMessage(account) }),
        });
      }
      return refusal;
    },
    [signMessageAsync]
  );

  const requestWallet = useCallback(async () => {
    if (wallet == null || (await refuse(wallet.account.address)) != null) return undefined;
    return checkedWallet(wallet, refuse);
  }, [wallet, refuse]);

  const account = wallet?.account.address;
  const refusal = refusalAtRest(account);
  return { isWalletReady: account != null && refusal == null, refusal, requestWallet };
}
