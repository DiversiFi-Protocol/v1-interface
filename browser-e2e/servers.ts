/*
 * Settings the dev servers in playwright.config.ts and the specs that open them share.
 */

/**
 * A host name the browser resolves to this computer (Chromium's `--host-resolver-rules`, set in
 * playwright.config.ts), so the devnet wallet's specs open the app the way a phone opens it on a Tailscale address:
 * over plain http on a host that is not localhost. Such a page is not a secure context, so browser features kept for
 * secure pages, such as `crypto.randomUUID`, are missing there, as they are on the real address.
 *
 * Plain version: a made-up web address that points at this computer, so the test sees the app the way another device
 * on the network sees it.
 */
export const PLAIN_HTTP_HOST = 'devnet.test';

/**
 * The path on the site where the devnet-wallet project's dev server forwards the chain's RPC (`VITE_LOCAL_RPC_URL` as
 * a path, `vite.config.ts`), so the page reaches the chain through the address it was opened at, as a phone reaches
 * the hosted devnet's chain through its Tailscale address.
 */
export const SITE_CHAIN_RPC_PATH = '/chain-rpc';

/** The devnet wallet's roles, the devnet's own (`./chain.ts`, `ACCOUNTS`), in `VITE_DEVNET_WALLET_LABELS` form. */
export const DEVNET_WALLET_LABELS = '5=Whitelisted depositor;7=Screened depositor;1=Operator';

/** Where the mainnet build is written, away from `dist`, which the deploy builds own. */
export const MAINNET_BUILD_DIR = 'node_modules/.e2e-mainnet-build';

/** Where the testnet build is written, away from `dist` likewise. */
export const TESTNET_BUILD_DIR = 'node_modules/.e2e-testnet-build';

/** The mainnet build the Worker's tests serve (playwright.worker.config.ts), so the two configs can run at once. */
export const WORKER_BUILD_DIR = 'node_modules/.e2e-worker-build';

/** The local chain's app as the Worker serves it, for the specs of what a visitor from each place can send. */
export const JURISDICTION_BUILD_DIR = 'node_modules/.e2e-jurisdiction-build';

const WRANGLER_DIR = 'browser-e2e/wrangler';

/** Installs the Wrangler pinned for the tests, which is kept out of the app's own packages. */
export const INSTALL_WRANGLER = `pnpm --dir ${WRANGLER_DIR} install --frozen-lockfile --prefer-offline`;

/**
 * Serves a build through the site's own Worker, with the settings it is deployed with, in Cloudflare's runtime on this
 * computer.
 */
export const serveThroughWorker = ({
  settings,
  buildDir,
  port,
}: {
  settings: 'wrangler.mainnet.jsonc' | 'wrangler.testnet.jsonc';
  buildDir: string;
  port: number;
}) =>
  `${WRANGLER_DIR}/node_modules/.bin/wrangler dev --config ${settings} --assets ${buildDir} ` +
  `--ip 127.0.0.1 --port ${port} --show-interactive-dev-session=false`;

/** Without these, Wrangler asks Cloudflare where this computer is and reports its use. */
export const WRANGLER_STAYS_LOCAL = {
  CLOUDFLARE_CF_FETCH_ENABLED: 'false',
  WRANGLER_SEND_METRICS: 'false',
};

/** The port the specs run their indexer on, which the indexer project's app is told. */
export const INDEXER_PORT = Number(process.env.E2E_INDEXER_PORT ?? 8592);

/** The port the specs run their copy of Sepolia's reserve on (`./sepoliaCopy.ts`). */
export const SEPOLIA_COPY_PORT = Number(process.env.E2E_SEPOLIA_COPY_PORT ?? 8593);
