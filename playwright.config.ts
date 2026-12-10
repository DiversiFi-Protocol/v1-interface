import { defineConfig, devices } from '@playwright/test';

/**
 * Browser end-to-end tests: the real app in a real browser, against a private chain with the USD Prime Vault on it,
 * driven the way a person drives it - typing into fields, reading what the page says, pressing buttons.
 *
 * They need `pnpm e2e:chain` first, which deploys that chain and writes the app's wiring to `.env.e2e.local`; the dev
 * servers below serve the app in the matching Vite mode. Two servers: the app with the chain's vault list, and the
 * same app built with an empty list, for the spec that checks the Vaults section is hidden then
 * (`*.emptyList.spec.ts`).
 *
 * One worker: the tests share one chain, and each one that changes it takes a snapshot and reverts to it, which would
 * undo another test's work if two ran at once.
 *
 * Plain version: these open the app in a browser and use it like a person would, on a test chain of their own.
 */
const appPort = Number(process.env.E2E_APP_PORT ?? 5191);
const emptyListAppPort = appPort + 1;
const EMPTY_LIST_SPECS = '**/*.emptyList.spec.ts';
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
    { name: 'app', testIgnore: EMPTY_LIST_SPECS },
    {
      name: 'empty-list',
      testMatch: EMPTY_LIST_SPECS,
      use: { baseURL: `http://127.0.0.1:${emptyListAppPort}` },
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
  ],
});
