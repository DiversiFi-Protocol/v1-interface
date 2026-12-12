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

/** The devnet wallet's roles, the devnet's own (`./chain.ts`, `ACCOUNTS`), in `VITE_DEVNET_WALLET_LABELS` form. */
export const DEVNET_WALLET_LABELS = '5=Whitelisted depositor;7=Screened depositor;1=Operator';

/** Where the mainnet build is written, away from `dist`, which the deploy builds own. */
export const MAINNET_BUILD_DIR = 'node_modules/.e2e-mainnet-build';

/** The port the specs run their indexer on, which the indexer project's app is told. */
export const INDEXER_PORT = Number(process.env.E2E_INDEXER_PORT ?? 8592);
