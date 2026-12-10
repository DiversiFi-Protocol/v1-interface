import { defineConfig, devices } from '@playwright/test';
import { readFileSync } from 'node:fs';

import { DEVNET_WALLET_LABELS, MAINNET_BUILD_DIR, PLAIN_HTTP_HOST } from './browser-e2e/servers';

/**
 * Browser end-to-end tests: the real app in a real browser, against a private chain with the USD Prime Vault on it,
 * driven the way a person drives it - typing into fields, reading what the page says, pressing buttons.
 *
 * They need `pnpm e2e:chain` first, which deploys that chain and writes the app's wiring to `.env.e2e.local`; the dev
 * servers below serve the app in the matching Vite mode. Four servers: the app with the chain's vault list; the same
 * app built with an empty list, for the spec that checks the Vaults section is hidden then (`*.emptyList.spec.ts`);
 * the app with the devnet wallet, opened over plain http on a host that is not localhost, as a phone opens it on a
 * Tailscale address (`*.devnetWallet.spec.ts`); and a mainnet build, given the devnet wallet's settings, for the spec
 * that checks the wallet is not in it (`*.mainnetBuild.spec.ts`).
 *
 * One worker: the tests share one chain, and each one that changes it takes a snapshot and reverts to it, which would
 * undo another test's work if two ran at once.
 *
 * Plain version: these open the app in a browser and use it like a person would, on a test chain of their own.
 */
const appPort = Number(process.env.E2E_APP_PORT ?? 5191);
const emptyListAppPort = appPort + 1;
const devnetWalletAppPort = appPort + 2;
const mainnetBuildAppPort = appPort + 3;
const EMPTY_LIST_SPECS = '**/*.emptyList.spec.ts';
const DEVNET_WALLET_SPECS = '**/*.devnetWallet.spec.ts';
const MAINNET_BUILD_SPECS = '**/*.mainnetBuild.spec.ts';

/**
 * The chain's RPC as the plain-http page reaches it: the wiring's address, under `PLAIN_HTTP_HOST`, as the devnet's
 * RPC is reached on the Tailscale address. Read here rather than from `browser-e2e/chain.ts`, so listing the tests
 * works before the chain is up.
 */
const plainHttpRpcUrl = () => {
  let wiring = '';
  try {
    wiring = readFileSync(new URL('./.env.e2e.local', import.meta.url), 'utf8');
  } catch {
    return '';
  }
  const rpcLine = wiring.split('\n').find((line) => line.startsWith('VITE_LOCAL_RPC_URL='));
  if (rpcLine == null) return '';
  const rpcUrl = new URL(rpcLine.slice('VITE_LOCAL_RPC_URL='.length).trim());
  rpcUrl.hostname = PLAIN_HTTP_HOST;
  return rpcUrl.origin;
};
/** One Vite dependency cache per server, so two servers never overwrite each other's prepared files. */
const viteCacheFor = (port: number) => `node_modules/.vite-e2e-${port}`;

export default defineConfig({
  testDir: './browser-e2e',
  testMatch: '**/*.spec.ts',
  workers: 1,
  fullyParallel: false,
  timeout: 120_000,
  expect: { timeout: 30_000 },
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://127.0.0.1:${appPort}`,
    viewport: { width: 1440, height: 1000 },
    trace: 'retain-on-failure',
    // Chromium's shared memory stays in /dev/shm rather than the shared /tmp, which other work on this machine fills.
    launchOptions: { ignoreDefaultArgs: ['--disable-dev-shm-usage'] },
  },
  projects: [
    { name: 'app', testIgnore: [EMPTY_LIST_SPECS, DEVNET_WALLET_SPECS, MAINNET_BUILD_SPECS] },
    {
      name: 'empty-list',
      testMatch: EMPTY_LIST_SPECS,
      use: { baseURL: `http://127.0.0.1:${emptyListAppPort}` },
    },
    {
      name: 'devnet-wallet',
      testMatch: DEVNET_WALLET_SPECS,
      use: {
        baseURL: `http://${PLAIN_HTTP_HOST}:${devnetWalletAppPort}`,
        launchOptions: {
          ignoreDefaultArgs: ['--disable-dev-shm-usage'],
          args: [`--host-resolver-rules=MAP ${PLAIN_HTTP_HOST} 127.0.0.1`],
        },
      },
    },
    {
      name: 'mainnet-build',
      testMatch: MAINNET_BUILD_SPECS,
      use: { baseURL: `http://127.0.0.1:${mainnetBuildAppPort}` },
    },
  ],
  webServer: [
    {
      command: `pnpm exec vite --mode e2e --port ${appPort} --strictPort --host 127.0.0.1`,
      url: `http://127.0.0.1:${appPort}`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { DEV_SERVER_CACHE_DIR: viteCacheFor(appPort) },
    },
    {
      command: `pnpm exec vite --mode e2e --port ${emptyListAppPort} --strictPort --host 127.0.0.1`,
      url: `http://127.0.0.1:${emptyListAppPort}`,
      reuseExistingServer: false,
      timeout: 120_000,
      // A variable set here wins over the env files: this server's build lists no vaults at all.
      env: { VITE_LOCAL_VAULTS: '', DEV_SERVER_CACHE_DIR: viteCacheFor(emptyListAppPort) },
    },
    {
      command: `pnpm exec vite --mode e2e --port ${devnetWalletAppPort} --strictPort --host 127.0.0.1`,
      url: `http://127.0.0.1:${devnetWalletAppPort}`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        VITE_DEVNET_WALLET: 'true',
        VITE_DEVNET_WALLET_LABELS: DEVNET_WALLET_LABELS,
        VITE_LOCAL_RPC_URL: plainHttpRpcUrl(),
        DEV_SERVER_ALLOWED_HOSTS: PLAIN_HTTP_HOST,
        DEV_SERVER_CACHE_DIR: viteCacheFor(devnetWalletAppPort),
      },
    },
    {
      // The production bundle, as `pnpm build` makes it for app.diversifi.tech, with the devnet wallet asked for.
      command:
        `pnpm exec vite build --mode mainnet --outDir ${MAINNET_BUILD_DIR} --emptyOutDir --logLevel warn && ` +
        `pnpm exec vite preview --mode mainnet --outDir ${MAINNET_BUILD_DIR} --port ${mainnetBuildAppPort} ` +
        `--strictPort --host 127.0.0.1`,
      url: `http://127.0.0.1:${mainnetBuildAppPort}`,
      reuseExistingServer: false,
      timeout: 300_000,
      env: {
        VITE_DEVNET_WALLET: 'true',
        VITE_DEVNET_WALLET_LABELS: DEVNET_WALLET_LABELS,
      },
    },
  ],
});
