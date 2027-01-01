import type { Page } from '@playwright/test';
import type { Address, Hex } from 'viem';

import { RPC_URL } from './chain';

export type WalletRequest = { method: string; params: unknown[] };
export type WalletAnswer = { result: unknown } | { error: { code: number; message: string } };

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
  // Kept over reloads, as a wallet keeps the sites it was connected to.
  const CONNECTED = '__testWalletConnected';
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
  let selected = account;
  const flags = window as unknown as {
    __testWalletFault?: { sendsFirst: number; fault: 'decline' | 'lose-answer' };
    __askWatchedWallet?: (request: WalletRequest) => Promise<WalletAnswer | null>;
  };
  const provider = {
    async request({ method, params }: { method: string; params?: unknown[] }) {
      const answer = await flags.__askWatchedWallet?.({ method, params: params ?? [] });
      if (answer != null) {
        if ('error' in answer) throw Object.assign(new Error(answer.error.message), answer.error);
        return answer.result;
      }
      switch (method) {
        case 'eth_requestAccounts':
          sessionStorage.setItem(CONNECTED, 'true');
          emit('connect', { chainId: chainIdHex });
          return [selected];
        case 'eth_accounts':
          return sessionStorage.getItem(CONNECTED) == null ? [] : [selected];
        case 'eth_chainId':
          return chainIdHex;
        case 'wallet_switchEthereumChain':
          chainIdHex = (params?.[0] as { chainId: string }).chainId;
          emit('chainChanged', chainIdHex);
          return null;
        case 'wallet_revokePermissions':
          sessionStorage.removeItem(CONNECTED);
          return null;
        // Not a wallet's own method: `moveWalletToAccount` and `pickAccountInWallet` ask for it. A wallet tells only
        // the sites it is connected to; the app connects by itself to an account it is told of.
        case 'test_selectAccount':
          selected = params?.[0] as string;
          if (sessionStorage.getItem(CONNECTED) != null) emit('accountsChanged', [selected]);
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
        case 'eth_sendTransaction': {
          // See `failTransactionAfter`.
          const fault = flags.__testWalletFault;
          if (fault == null) return forward(method, params);
          if (fault.sendsFirst > 0) {
            fault.sendsFirst -= 1;
            return forward(method, params);
          }
          flags.__testWalletFault = undefined;
          if (fault.fault === 'decline') {
            throw Object.assign(new Error('User rejected the request.'), { code: 4001 });
          }
          // Sent, and then the answer is lost, as when the wallet's connection drops after it broadcast.
          await forward(method, params);
          throw Object.assign(new Error('The wallet lost its connection.'), { code: -32603 });
        }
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

/**
 * Keeps a list of what the page asks the test wallet, over reloads too, and lets a test answer in the wallet's place:
 * what `answer` gives nothing for, the wallet answers as it always does. Call it before `openConnected`.
 */
export const watchWallet = async (page: Page) => {
  const requests: WalletRequest[] = [];
  const watched = {
    answer: undefined as
      | ((request: WalletRequest) => Promise<WalletAnswer | undefined>)
      | undefined,
    /** What the page asked with `method` so far. */
    asked: (method: string) => requests.filter((request) => request.method === method),
  };
  await page.exposeFunction('__askWatchedWallet', async (request: WalletRequest) => {
    requests.push(request);
    return (await watched.answer?.(request)) ?? null;
  });
  return watched;
};

/** What a wallet answers when the person presses Reject. */
export const DECLINED: WalletAnswer = {
  error: { code: 4001, message: 'User rejected the request.' },
};

/**
 * Has the test wallet send the next `sends` transactions it is asked to send, then fail the one after: `decline` it as
 * a person pressing Reject would, so it is not sent, or `lose-answer`: send it and then answer with an error, as a
 * wallet whose connection drops after it broadcast, so the page cannot know it was sent.
 */
export async function failTransactionAfter(
  page: Page,
  sends: number,
  fault: 'decline' | 'lose-answer'
) {
  await page.evaluate(
    (walletFault) => {
      (window as unknown as { __testWalletFault?: typeof walletFault }).__testWalletFault =
        walletFault;
    },
    { sendsFirst: sends, fault }
  );
}

/** Has the test wallet decline the next transaction it is asked to send, as a person would. */
export const rejectNextTransaction = (page: Page) => failTransactionAfter(page, 0, 'decline');

/** Asks the test wallet something from outside the app, as its own window does when a person picks something in it. */
const askWallet = (page: Page, method: string, params: unknown[] = []) =>
  page.evaluate(
    async (call) => {
      type Announcement = CustomEvent<{
        provider: { request: (call: { method: string; params: unknown[] }) => Promise<unknown> };
      }>;
      const { detail: wallet } = await new Promise<Announcement>((resolve) => {
        window.addEventListener('eip6963:announceProvider', (event) =>
          resolve(event as Announcement)
        );
        window.dispatchEvent(new Event('eip6963:requestProvider'));
      });
      return wallet.provider.request(call);
    },
    { method, params }
  );

/** Has the test wallet move to another network, as a person choosing one inside their wallet does. */
export const moveWalletToNetwork = (page: Page, chainIdHex: Hex) =>
  askWallet(page, 'wallet_switchEthereumChain', [{ chainId: chainIdHex }]);

/** Has the test wallet move to another of the chain's unlocked accounts, as a person choosing one in their wallet does. */
export const moveWalletToAccount = async (page: Page, account: Address) => {
  await askWallet(page, 'test_selectAccount', [account]);
  await page.getByRole('button', { name: `connected as ${account}. disconnect` }).waitFor();
};

/** The network the test wallet is on now, as its chain id in hex. */
export const walletNetwork = (page: Page) => askWallet(page, 'eth_chainId');

/**
 * Puts the test wallet, holding `account`, in every page opened from here on, connected only once `connectWallet` runs.
 * The wallet sends to the browser tests' chain, or to the anvil at `rpcUrl`.
 */
export const installWallet = (page: Page, account: Address, rpcUrl: string = RPC_URL) =>
  page.addInitScript(installTestWallet, { rpcUrl, account });

/** Connects the installed test wallet on the page as it stands, through the app's own connect button and wallet list. */
export async function connectWallet(page: Page, account: Address) {
  await page.getByRole('button', { name: 'connect wallet', exact: true }).first().click();
  await page.getByRole('button', { name: /Anvil Test Wallet/ }).click();
  await page.getByRole('button', { name: `connected as ${account}. disconnect` }).waitFor();
}

/** Disconnects the wallet connected as `account` through the app's own wallet button. */
export async function disconnectWallet(page: Page, account: Address) {
  await page.getByRole('button', { name: `connected as ${account}. disconnect` }).click();
  await page.getByRole('button', { name: 'connect wallet', exact: true }).first().waitFor();
}

/** Picks the account the test wallet will connect as, while it is not connected. */
export const pickAccountInWallet = (page: Page, account: Address) =>
  askWallet(page, 'test_selectAccount', [account]);

/** Opens `path` with the test wallet connected as `account`, sending as `installWallet` says. */
export async function openConnected(
  page: Page,
  path: string,
  account: Address,
  rpcUrl: string = RPC_URL
) {
  await installWallet(page, account, rpcUrl);
  await page.goto(path);
  await connectWallet(page, account);
}
