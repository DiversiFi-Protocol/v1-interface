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

/**
 * Serves a build through a site's own Worker, exactly as a deploy uploads it, in Cloudflare's runtime on this computer
 * (`scripts/serve-site.mjs`).
 */
export const serveThroughWorker = ({
  site,
  buildDir,
  port,
}: {
  site: 'mainnet' | 'testnet';
  buildDir: string;
  port: number;
}) => `node scripts/serve-site.mjs --site ${site} --build ${buildDir} --port ${port}`;

/**
 * The key for reading the blockchain that the Worker's tests build the app with. A deploy refuses a build without one,
 * and its test compares what goes out with the build the other tests visit, so both are given this one.
 */
export const MADE_UP_BLOCKCHAIN_KEY = 'a-made-up-key-that-reads-nothing';

/** Where the server above keeps the modules it runs. */
export const modulesServedAt = (port: number) => `node_modules/.serve-site/${port}/modules`;

/** The port the specs run their indexer on, which the indexer project's app is told. */
export const INDEXER_PORT = Number(process.env.E2E_INDEXER_PORT ?? 8592);

/** The port the specs run their copy of Sepolia's reserve on (`./sepoliaCopy.ts`). */
export const SEPOLIA_COPY_PORT = Number(process.env.E2E_SEPOLIA_COPY_PORT ?? 8593);

/**
 * The port a spec serves the mainnet build on through the site's own Worker, which says where the visitor is: past the
 * ports of the configs' own servers.
 */
export const MAINNET_WORKER_PORT = Number(process.env.E2E_APP_PORT ?? 5191) + 12;

/** The port the specs run the terms service on, which the terms project's app is told. */
export const TERMS_SERVICE_PORT = Number(process.env.E2E_TERMS_SERVICE_PORT ?? 8594);
