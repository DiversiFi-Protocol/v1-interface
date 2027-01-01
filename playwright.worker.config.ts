import { defineConfig, devices } from '@playwright/test';

import {
  MADE_UP_BLOCKCHAIN_KEY,
  serveThroughWorker,
  WORKER_BUILD_DIR,
} from './browser-e2e/servers';

/**
 * Tests of the Cloudflare Worker that serves app.diversifi.tech and of the command that deploys it
 * (`*.worker.spec.ts`): the mainnet production build in the Worker a deploy uploads, with that site's settings, in
 * Cloudflare's own runtime on this computer. They need no chain, so they have a config of their own beside
 * `playwright.config.ts`.
 *
 * Plain version: these open the real website's program on this computer and visit it as people from different countries.
 */
const workerPort = Number(process.env.E2E_WORKER_PORT ?? 5201);

export default defineConfig({
  testDir: './browser-e2e',
  testMatch: '**/*.worker.spec.ts',
  workers: 4,
  fullyParallel: true,
  timeout: 60_000,
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://127.0.0.1:${workerPort}`,
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
    // Chromium's shared memory stays in /dev/shm rather than the shared /tmp, which other work on this machine fills.
    launchOptions: { ignoreDefaultArgs: ['--disable-dev-shm-usage'] },
  },
  webServer: {
    command:
      `pnpm exec vite build --mode mainnet --outDir ${WORKER_BUILD_DIR} --emptyOutDir --logLevel warn && ` +
      serveThroughWorker({ site: 'mainnet', buildDir: WORKER_BUILD_DIR, port: workerPort }),
    url: `http://127.0.0.1:${workerPort}`,
    reuseExistingServer: false,
    timeout: 300_000,
    env: { VITE_ALCHEMY_API_KEY: MADE_UP_BLOCKCHAIN_KEY },
  },
});
