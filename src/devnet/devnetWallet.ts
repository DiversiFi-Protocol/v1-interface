import type { EIP1193Provider } from 'viem';
import { injected } from 'wagmi/connectors';

import { DEVNET_WALLET_IN_BUILD, DEVNET_WALLET_LABELS, envVar } from '@/constants/environment';

// Ported from v2-interface's src/devnet/devnetWallet.ts (origin/main 4b7316f), by way of usd-prime-app's copy, with
// its state built on first use so that a build without the wallet drops all of it.

/**
 * The devnet wallet: a browser wallet for the local anvil chain only, so a phone or a laptop with no wallet extension
 * can act as any of anvil's ten default accounts.
 *
 * It is the browser tests' injected wallet (`browser-e2e/wallet.ts`) cut down and moved into the app: an EIP-1193
 * provider that answers the account and the chain itself and forwards everything else, transactions included, to
 * anvil, which holds its default accounts unlocked. So no key is ever in the page; anvil signs. ConnectKit lists it
 * beside any other wallet as "Devnet wallet" (`devnetWalletConnectors`), and `DevnetWalletPicker` chooses which account
 * it is.
 *
 * It exists only where `DEVNET_WALLET_IN_BUILD` holds, and it answers nothing unless the RPC the app reads answers
 * chain id 31337.
 *
 * Plain version: on the test chain only, the app offers a pretend wallet with a list of test accounts to choose from;
 * the test chain itself signs for them, so no secret is ever in the page.
 */
export const devnetWalletEnabled = DEVNET_WALLET_IN_BUILD;

/** Anvil's ten default accounts, from its published test mnemonic. */
const ANVIL_ACCOUNTS = [
  '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
  '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
  '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC',
  '0x90F79bf6EB2c4f870365E785982E1f101E93b906',
  '0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65',
  '0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc',
  '0x976EA74026E726554dB657fA54763abd0C3a0aa9',
  '0x14dC79964da2C08b23698B3D3cc7Ca32193d9955',
  '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
  '0xa0Ee7A142d267C1f36714E4a8F75612F20a79720',
] as const;

export type DevnetAccount = { index: number; address: string; label: string };

const ACCOUNT_STORAGE_KEY = 'devnet-wallet-account';
const CONNECTED_STORAGE_KEY = 'devnet-wallet-connected';
const DEVNET_CHAIN_ID_HEX = '0x7a69';

/**
 * Each account with the role `VITE_DEVNET_WALLET_LABELS` gives it, written as `index=label;index=label`, e.g.
 * `5=Whitelisted depositor;7=Screened depositor`. Labelled accounts come first, in the order listed; the rest follow as
 * "Anvil #N".
 */
const parseDevnetAccounts = (labelSetting: string): DevnetAccount[] => {
  const labels = new Map<number, string>();
  for (const entry of labelSetting.split(';')) {
    const separator = entry.indexOf('=');
    const index = Number(entry.slice(0, separator));
    const label = entry.slice(separator + 1).trim();
    if (separator > 0 && Number.isInteger(index) && ANVIL_ACCOUNTS[index] != null && label) {
      labels.set(index, label);
    }
  }
  const labelled = [...labels].map(([index, label]) => ({
    index,
    address: ANVIL_ACCOUNTS[index],
    label,
  }));
  const rest = ANVIL_ACCOUNTS.flatMap((address, index) =>
    labels.has(index) ? [] : [{ index, address, label: `Anvil #${index}` }]
  );
  return [...labelled, ...rest];
};

const readStored = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const store = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage blocked: the choice lasts until the page reloads.
  }
};

/** The wallet's accounts, its provider and its account choice, built once, on first use. */
const createDevnetWallet = () => {
  const localRpcUrl = envVar.localRpcUrl;
  const accounts = parseDevnetAccounts(DEVNET_WALLET_LABELS);
  const storedAccount = readStored(ACCOUNT_STORAGE_KEY);
  let account =
    accounts.find((candidate) => candidate.address === storedAccount)?.address ??
    accounts[0].address;
  let connected = readStored(CONNECTED_STORAGE_KEY) === 'true';
  let rpcRequestId = 1;
  const providerListeners: Record<string, ((payload: unknown) => void)[]> = {};
  const accountListeners = new Set<() => void>();
  const emit = (event: string, payload: unknown) =>
    (providerListeners[event] ?? []).forEach((listener) => listener(payload));

  const forward = async (method: string, params: unknown) => {
    const response = await fetch(localRpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: rpcRequestId++, method, params: params ?? [] }),
    });
    const body = await response.json();
    if (body.error) throw Object.assign(new Error(body.error.message), body.error);
    return body.result;
  };

  /**
   * Whether the RPC answers chain 31337. Every request waits for this answer and is refused when the RPC is any other
   * chain. An answer is kept for the life of the page; an RPC that cannot be reached refuses that request and is asked
   * again on the next one.
   */
  let rpcIsDevnet: Promise<boolean> | undefined;
  const checkRpcIsDevnet = () =>
    (rpcIsDevnet ??= forward('eth_chainId', []).then(
      (rpcChainId) => rpcChainId === DEVNET_CHAIN_ID_HEX,
      (error) => {
        rpcIsDevnet = undefined;
        throw Object.assign(new Error(`${localRpcUrl} could not be reached.`), {
          code: 4900,
          cause: error,
        });
      }
    ));

  const provider = {
    async request({ method, params }: { method: string; params?: unknown[] }) {
      if (!(await checkRpcIsDevnet())) {
        throw Object.assign(new Error(`${localRpcUrl} is not the devnet (chain 31337).`), {
          code: 4900,
        });
      }
      switch (method) {
        case 'eth_requestAccounts':
          connected = true;
          store(CONNECTED_STORAGE_KEY, 'true');
          emit('connect', { chainId: DEVNET_CHAIN_ID_HEX });
          return [account];
        case 'eth_accounts':
          return connected ? [account] : [];
        case 'eth_chainId':
          return DEVNET_CHAIN_ID_HEX;
        case 'wallet_switchEthereumChain':
          if ((params?.[0] as { chainId?: string } | undefined)?.chainId !== DEVNET_CHAIN_ID_HEX) {
            throw Object.assign(new Error('The devnet wallet only knows the devnet.'), {
              code: 4902,
            });
          }
          return null;
        case 'wallet_addEthereumChain':
          return null;
        case 'wallet_requestPermissions':
        case 'wallet_getPermissions':
          return [{ parentCapability: 'eth_accounts' }];
        case 'wallet_revokePermissions':
          connected = false;
          store(CONNECTED_STORAGE_KEY, 'false');
          emit('accountsChanged', []);
          return null;
        case 'wallet_getCapabilities':
        case 'wallet_sendCalls':
          throw Object.assign(new Error(`${method} is not supported by the devnet wallet.`), {
            code: 4200,
          });
        default:
          return forward(method, params);
      }
    },
    on(event: string, listener: (payload: unknown) => void) {
      (providerListeners[event] ??= []).push(listener);
      return provider;
    },
    removeListener(event: string, listener: (payload: unknown) => void) {
      providerListeners[event] = (providerListeners[event] ?? []).filter(
        (existing) => existing !== listener
      );
      return provider;
    },
  };

  return {
    accounts,
    // A minimal EIP-1193 provider: the method and event types are checked inside it.
    provider: provider as unknown as EIP1193Provider,
    currentAccount: () => account,
    /** Makes `address` the wallet's account, telling the app at once when it is connected. */
    chooseAccount: (address: string) => {
      account = address;
      store(ACCOUNT_STORAGE_KEY, address);
      if (connected) emit('accountsChanged', [address]);
      accountListeners.forEach((listener) => listener());
    },
    subscribeToAccount: (listener: () => void) => {
      accountListeners.add(listener);
      return () => {
        accountListeners.delete(listener);
      };
    },
  };
};

let devnetWalletInstance: ReturnType<typeof createDevnetWallet> | undefined;

/** The one devnet wallet of this page. Only call it when `devnetWalletEnabled`. */
export const devnetWallet = () => (devnetWalletInstance ??= createDevnetWallet());

const DEVNET_WALLET_ICON =
  'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" rx="6" fill="%23f2c86c"/><text x="16" y="22" font-size="16" font-family="monospace" text-anchor="middle" fill="%230d0e10">D</text></svg>';

/**
 * The wagmi connectors the devnet wallet adds: none unless `devnetWalletEnabled`. A connector in the config from the
 * start, rather than an EIP-6963 announcement, because wagmi drops an announcement made before its stored state is
 * restored, and one made later comes after its reconnect on page load, which would leave the wallet disconnected after
 * every reload.
 */
export const devnetWalletConnectors = () =>
  devnetWalletEnabled
    ? [
        injected({
          target: {
            id: 'devnetWallet',
            name: 'Devnet wallet',
            icon: DEVNET_WALLET_ICON,
            provider: () => devnetWallet().provider,
          },
        }),
      ]
    : [];
