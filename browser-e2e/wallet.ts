import type { Page } from '@playwright/test';
import type { Address } from 'viem';

import { RPC_URL } from './chain';

/**
 * An injected test wallet for the page: an EIP-6963 provider that answers the account and the chain itself and
 * forwards everything else, transactions included, to anvil, which holds the devnet accounts unlocked. No key is ever
 * typed into the page. Ported from v2-interface's `browser-e2e/wallet.ts` (without its bundled-call and fault modes).
 *
 * Runs in the browser before the app loads, so it is written without imports.
 */
function installTestWallet({ rpcUrl, account }: { rpcUrl: string; account: string }) {
  const listeners: Record<string, ((payload: unknown) => void)[]> = {};
  let chainIdHex = '0x7a69';
  let connected = false;
  let requestId = 1;
  const emit = (event: string, payload: unknown) =>
    (listeners[event] ?? []).forEach((listener) => listener(payload));
  const forward = async (method: string, params: unknown) => {
    const response = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: requestId++, method, params: params ?? [] }),
    });
    const body = await response.json();
    if (body.error) throw Object.assign(new Error(body.error.message), body.error);
    return body.result;
  };
  const flags = window as unknown as { __testWalletSendsBeforeReject?: number };
  const provider = {
    async request({ method, params }: { method: string; params?: unknown[] }) {
      switch (method) {
        case 'eth_requestAccounts':
          connected = true;
          emit('connect', { chainId: chainIdHex });
          return [account];
        case 'eth_accounts':
          return connected ? [account] : [];
        case 'eth_chainId':
          return chainIdHex;
        case 'wallet_switchEthereumChain':
          chainIdHex = (params?.[0] as { chainId: string }).chainId;
          emit('chainChanged', chainIdHex);
          return null;
        case 'wallet_addEthereumChain':
          return null;
        case 'wallet_requestPermissions':
        case 'wallet_getPermissions':
          return [{ parentCapability: 'eth_accounts' }];
        case 'wallet_getCapabilities':
        case 'wallet_sendCalls':
          throw Object.assign(new Error(`${method} is not supported by this wallet.`), {
            code: 4200,
          });
        case 'eth_sendTransaction':
          // Declined in the wallet, as a person pressing Reject would: see `rejectTransactionAfter`.
          if (flags.__testWalletSendsBeforeReject === 0) {
            flags.__testWalletSendsBeforeReject = undefined;
            throw Object.assign(new Error('User rejected the request.'), { code: 4001 });
          }
          if (flags.__testWalletSendsBeforeReject != null) flags.__testWalletSendsBeforeReject -= 1;
          return forward(method, params);
        default:
          return forward(method, params);
      }
    },
    on(event: string, listener: (payload: unknown) => void) {
      (listeners[event] ??= []).push(listener);
      return provider;
    },
    removeListener(event: string, listener: (payload: unknown) => void) {
      listeners[event] = (listeners[event] ?? []).filter((existing) => existing !== listener);
      return provider;
    },
  };
  const info = {
    uuid: '6f1d7d6e-0c1a-4f4e-9d1f-7e57a11e7000',
    name: 'Anvil Test Wallet',
    icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="%23888"/></svg>',
    rdns: 'dev.anvil.testwallet',
  };
  const announce = () =>
    window.dispatchEvent(
      new CustomEvent('eip6963:announceProvider', { detail: Object.freeze({ info, provider }) })
    );
  window.addEventListener('eip6963:requestProvider', announce);
  announce();
}

/** Has the test wallet send the next `sends` transactions it is asked to send, then decline one, as a person would. */
export async function rejectTransactionAfter(page: Page, sends: number) {
  await page.evaluate((count) => {
    (
      window as unknown as { __testWalletSendsBeforeReject?: number }
    ).__testWalletSendsBeforeReject = count;
  }, sends);
}

/** Has the test wallet decline the next transaction it is asked to send, as a person would. */
export const rejectNextTransaction = (page: Page) => rejectTransactionAfter(page, 0);

/** Opens `path` with the test wallet connected as `account`, through the app's own connect button and wallet list. */
export async function openConnected(page: Page, path: string, account: Address) {
  await page.addInitScript(installTestWallet, { rpcUrl: RPC_URL, account });
  await page.goto(path);
  await page.getByRole('button', { name: 'connect wallet', exact: true }).first().click();
  await page.getByRole('button', { name: /Anvil Test Wallet/ }).click();
  await page.getByRole('button', { name: `connected as ${account}. disconnect` }).waitFor();
}
