import { type Address, createWalletClient, type Transport, type WalletClient } from 'viem';

import { type TransactingRefusal, TransactingRefusedError } from './refusals';

/** What a wallet may be asked for any account: to name its network, or to change it. */
const NEEDS_NO_CHECK = new Set([
  'eth_chainId',
  'wallet_switchEthereumChain',
  'wallet_addEthereumChain',
]);

type WalletRequest = { method: string; params?: unknown };

/** The account a request sends from, where the request names one. */
const senderIn = ({ params }: WalletRequest) =>
  Array.isArray(params) ? (params[0] as { from?: Address } | undefined)?.from : undefined;

/**
 * The same wallet, except that `refuse` is asked about the sending account before each request that could move
 * anything, and the request never reaches the wallet when it answers with a refusal. The check sits on the wallet's
 * requests and not on the calls that make them, so every kind of send meets it, and so does each later step of a flow
 * started long before.
 */
export const checkedWallet = (
  wallet: WalletClient,
  refuse: (account: Address) => Promise<TransactingRefusal | undefined>
): WalletClient => {
  const { account } = wallet;
  if (account == null) throw new Error('This wallet has no account to check.');
  const request = async (call: WalletRequest, options?: unknown) => {
    const refusal = NEEDS_NO_CHECK.has(call.method)
      ? undefined
      : await refuse(senderIn(call) ?? account.address);
    if (refusal != null) throw new TransactingRefusedError(refusal);
    return (wallet.request as (call: WalletRequest, options?: unknown) => Promise<unknown>)(
      call,
      options
    );
  };
  // Handed over as it is: viem's own transports would ask again after a refusal, as after a lost connection.
  const transport = (() => ({ config: wallet.transport, request })) as unknown as Transport;
  return createWalletClient({
    account,
    chain: wallet.chain,
    pollingInterval: wallet.pollingInterval,
    transport,
  });
};
