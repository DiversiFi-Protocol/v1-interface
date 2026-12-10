import { defineConfig, devices } from '@playwright/test';

/**
 * Browser end-to-end tests: the production bundle, built the way `pnpm build` builds it for mainnet, served on this
 * computer and opened in a real browser.
 *
 * Plain version: these build the app, start it on this computer, and open its pages like a visitor would.
 */
const APP_PORT = 4173;
const BUILD_DIRECTORY = 'node_modules/.e2e-dist';

export default defineConfig({
  testDir: './browser-e2e',
  testMatch: '**/*.spec.ts',
  timeout: 120_000,
  expect: { timeout: 30_000 },
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://127.0.0.1:${APP_PORT}`,
    trace: 'retain-on-failure',
    // Chromium's shared memory stays in /dev/shm rather than the shared /tmp, which other work on this machine fills.
    launchOptions: { ignoreDefaultArgs: ['--disable-dev-shm-usage'] },
  },
  projects: [{ name: 'chromium' }],
  webServer: {
    command:
      `pnpm exec tsc -b && ` +
      `pnpm exec vite build --mode mainnet --outDir ${BUILD_DIRECTORY} --emptyOutDir --logLevel warn && ` +
      `pnpm exec vite preview --mode mainnet --outDir ${BUILD_DIRECTORY} --port ${APP_PORT} ` +
      `--strictPort --host 127.0.0.1`,
    url: `http://127.0.0.1:${APP_PORT}`,
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
