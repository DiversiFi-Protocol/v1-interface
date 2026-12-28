import { defineConfig, devices } from '@playwright/test';
import { readFileSync } from 'node:fs';

import {
  DEVNET_WALLET_LABELS,
  INDEXER_PORT,
  JURISDICTION_BUILD_DIR,
  MAINNET_BUILD_DIR,
  PLAIN_HTTP_HOST,
  serveThroughWorker,
  SITE_CHAIN_RPC_PATH,
  TERMS_SERVICE_PORT,
  TESTNET_BUILD_DIR,
} from './browser-e2e/servers';

/**
 * Browser end-to-end tests: the real app in a real browser, against a private chain with the USD Prime Vault on it,
 * driven the way a person drives it - typing into fields, reading what the page says, pressing buttons.
 *
 * They need `pnpm e2e:chain` first, which deploys that chain and writes the app's wiring to `.env.e2e.local`; the dev
 * servers below serve the app in the matching Vite mode. Ten servers: the app with the chain's vault list; the same
 * app given the chain's DiversiFi deployment records too, for the specs of the DFiUSD section (`*.dfiusd.spec.ts`);
 * the same
 * app built with an empty list, for the spec that checks the Vaults section is hidden then (`*.emptyList.spec.ts`);
 * the app with the devnet wallet, opened over plain http on a host that is not localhost and reaching the chain through
 * the site's own address, as a phone opens it on a Tailscale address (`*.devnetWallet.spec.ts`); and a mainnet build, given the devnet wallet's settings, for the specs
 * of the production bundle, one of which checks the wallet is not in it (`*.mainnetBuild.spec.ts`). The sixth is the app with no lens named for USD
 * Prime, for the measured rate (`*.noLens.spec.ts`). The seventh is the app told where an indexer is, which its
 * specs start themselves (`*.indexer.spec.ts`, `./browser-e2e/indexer.ts`). The eighth is a testnet build, for the specs
 * that check it names Sepolia and links to its pages (`*.testnetBuild.spec.ts`). The ninth is a build for the test chain
 * served by the site's own Worker, which says where the visitor is, for the specs of who may transact (`*.jurisdiction.spec.ts`). The tenth
 * is the app told where the terms service is, which its specs start themselves (`*.terms.spec.ts`,
 * `./browser-e2e/termsService.ts`), with the DiversiFi records and DiversiFi's savings vault in its list, so the specs
 * reach every kind of transaction this chain has. The specs of the Worker itself need no chain and have a config of
 * their own, `playwright.worker.config.ts`.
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
const dfiusdAppPort = appPort + 4;
const DFIUSD_SPECS = '**/*.dfiusd.spec.ts';
const noLensAppPort = appPort + 5;
const NO_LENS_SPECS = '**/*.noLens.spec.ts';
const indexerAppPort = appPort + 6;
const INDEXER_SPECS = '**/*.indexer.spec.ts';
const testnetBuildAppPort = appPort + 7;
const TESTNET_BUILD_SPECS = '**/*.testnetBuild.spec.ts';
const jurisdictionAppPort = appPort + 8;
const JURISDICTION_SPECS = '**/*.jurisdiction.spec.ts';
const termsAppPort = appPort + 9;
const TERMS_SPECS = '**/*.terms.spec.ts';
const WORKER_SPECS = '**/*.worker.spec.ts';

/** One line of the chain script's wiring, or nothing before the chain is up, so listing the tests still works. */
const wired = (name: string) => {
  try {
    const wiring = readFileSync(new URL('./.env.e2e.local', import.meta.url), 'utf8');
    const line = wiring.split('\n').find((candidate) => candidate.startsWith(`${name}=`));
    return line?.slice(name.length + 1).trim() ?? '';
  } catch {
    return '';
  }
};

/** The chain's vault list with no lens named, as a list written before the lens existed. */
const vaultListWithoutLens = () => {
  const list = wired('VITE_LOCAL_VAULTS');
  return list === ''
    ? ''
    : JSON.stringify(JSON.parse(list), (key, value) => (key === 'lens' ? undefined : value));
};

/** The chain's vault list and DiversiFi's savings vault, whose forms take and give shares at once. */
const vaultListWithSavingsVault = () => {
  const list = wired('VITE_LOCAL_VAULTS');
  const deployment = wired('E2E_DIVERSIFI_DEPLOYMENT');
  if (list === '' || deployment === '') return '';
  const { vaults } = JSON.parse(list) as { vaults: object[] };
  const { savingsVault } = (JSON.parse(deployment) as { contracts: { savingsVault: string } })
    .contracts;
  return JSON.stringify({
    vaults: [...vaults, { address: savingsVault, kind: 'erc4626', description: 'Saves DFiUSD.' }],
  });
};

/** The chain's vault list and a vault whose forms give shares, and pay them out, at once. */
const vaultListWithInstantVault = () => {
  const list = wired('VITE_LOCAL_VAULTS');
  const deployment = wired('E2E_DIVERSIFI_DEPLOYMENT');
  if (list === '' || deployment === '') return '';
  const { vaults } = JSON.parse(list) as { vaults: object[] };
  const { underlyingVaults } = JSON.parse(deployment) as { underlyingVaults: { daiSync: string } };
  return JSON.stringify({
    vaults: [
      ...vaults,
      { address: underlyingVaults.daiSync, kind: 'erc4626', description: 'Lends mDAI.' },
    ],
  });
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
    {
      name: 'app',
      testIgnore: [
        EMPTY_LIST_SPECS,
        DEVNET_WALLET_SPECS,
        MAINNET_BUILD_SPECS,
        DFIUSD_SPECS,
        NO_LENS_SPECS,
        INDEXER_SPECS,
        TESTNET_BUILD_SPECS,
        JURISDICTION_SPECS,
        TERMS_SPECS,
        WORKER_SPECS,
      ],
    },
    {
      name: 'terms',
      testMatch: TERMS_SPECS,
      use: { baseURL: `http://127.0.0.1:${termsAppPort}` },
    },
    {
      name: 'no-lens',
      testMatch: NO_LENS_SPECS,
      use: { baseURL: `http://127.0.0.1:${noLensAppPort}` },
    },
    {
      name: 'indexer',
      testMatch: INDEXER_SPECS,
      use: { baseURL: `http://127.0.0.1:${indexerAppPort}` },
    },
    {
      name: 'dfiusd',
      testMatch: DFIUSD_SPECS,
      use: { baseURL: `http://127.0.0.1:${dfiusdAppPort}` },
    },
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
    {
      name: 'testnet-build',
      testMatch: TESTNET_BUILD_SPECS,
      use: { baseURL: `http://127.0.0.1:${testnetBuildAppPort}` },
    },
    {
      name: 'jurisdiction',
      testMatch: JURISDICTION_SPECS,
      use: { baseURL: `http://127.0.0.1:${jurisdictionAppPort}` },
    },
  ],
  webServer: [
    {
      command: `pnpm exec vite --mode e2e --port ${termsAppPort} --strictPort --host 127.0.0.1`,
      url: `http://127.0.0.1:${termsAppPort}`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        VITE_TERMS_SERVICE_URL: `http://127.0.0.1:${TERMS_SERVICE_PORT}`,
        VITE_LOCAL_VAULTS: vaultListWithSavingsVault(),
        VITE_LOCAL_DEPLOYMENT: wired('E2E_DIVERSIFI_DEPLOYMENT'),
        VITE_LOCAL_EXTRA_FUND_RECORDS: wired('E2E_DIVERSIFI_EXTRA_FUNDS'),
        DEV_SERVER_CACHE_DIR: viteCacheFor(termsAppPort),
      },
    },
    {
      command: `pnpm exec vite --mode e2e --port ${indexerAppPort} --strictPort --host 127.0.0.1`,
      url: `http://127.0.0.1:${indexerAppPort}`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        VITE_INDEXER_URL: `http://127.0.0.1:${INDEXER_PORT}`,
        DEV_SERVER_CACHE_DIR: viteCacheFor(indexerAppPort),
      },
    },
    {
      command: `pnpm exec vite --mode e2e --port ${noLensAppPort} --strictPort --host 127.0.0.1`,
      url: `http://127.0.0.1:${noLensAppPort}`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        VITE_LOCAL_VAULTS: vaultListWithoutLens(),
        DEV_SERVER_CACHE_DIR: viteCacheFor(noLensAppPort),
      },
    },
    {
      command: `pnpm exec vite --mode e2e --port ${dfiusdAppPort} --strictPort --host 127.0.0.1`,
      url: `http://127.0.0.1:${dfiusdAppPort}`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        VITE_LOCAL_DEPLOYMENT: wired('E2E_DIVERSIFI_DEPLOYMENT'),
        VITE_LOCAL_EXTRA_FUND_RECORDS: wired('E2E_DIVERSIFI_EXTRA_FUNDS'),
        DEV_SERVER_CACHE_DIR: viteCacheFor(dfiusdAppPort),
      },
    },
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
        // The page reaches the chain only through the site, as the hosted devnet serves it to a phone.
        VITE_LOCAL_RPC_URL: SITE_CHAIN_RPC_PATH,
        DEV_SERVER_CHAIN_RPC: wired('VITE_LOCAL_RPC_URL'),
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
    {
      // The production bundle, as `pnpm build:testnet` makes it for testnet.diversifi.tech, behind that site's own
      // Worker: a page no Worker has marked sends nothing, and the specs redeem on it.
      command:
        `pnpm exec vite build --mode testnet --outDir ${TESTNET_BUILD_DIR} --emptyOutDir --logLevel warn && ` +
        serveThroughWorker({
          site: 'testnet',
          buildDir: TESTNET_BUILD_DIR,
          port: testnetBuildAppPort,
        }),
      url: `http://127.0.0.1:${testnetBuildAppPort}`,
      reuseExistingServer: false,
      timeout: 300_000,
    },
    {
      command:
        `pnpm exec vite build --mode e2e --outDir ${JURISDICTION_BUILD_DIR} --emptyOutDir --logLevel warn && ` +
        serveThroughWorker({
          site: 'mainnet',
          buildDir: JURISDICTION_BUILD_DIR,
          port: jurisdictionAppPort,
        }),
      url: `http://127.0.0.1:${jurisdictionAppPort}`,
      reuseExistingServer: false,
      timeout: 300_000,
      env: {
        VITE_LOCAL_VAULTS: vaultListWithInstantVault(),
        VITE_LOCAL_DEPLOYMENT: wired('E2E_DIVERSIFI_DEPLOYMENT'),
        VITE_LOCAL_EXTRA_FUND_RECORDS: wired('E2E_DIVERSIFI_EXTRA_FUNDS'),
      },
    },
  ],
});
