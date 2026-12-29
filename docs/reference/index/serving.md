# [Serving the app](../serving.md)

Scope: the two sites' Workers and their settings (`worker/index.ts`, `scripts/site-worker.mjs`, `SITES`, `siteWorkerModules`), the files they carry (`SITE_FILES`, `worker/site-files.d.ts`) and what a browser may keep, the deploy command and where it runs (`scripts/deploy-site.mjs`, `pnpm deploy:mainnet`, `pnpm deploy:testnet`, `CLOUDFLARE_API_BASE_URL`, Workers Builds), and the local server (`scripts/serve-site.mjs`, `serveThroughWorker`, `X-Test-CF-Blob`).

Status: implemented; Cloudflare's build settings are not switched over yet.

Decisions: `2026-12-28-the-worker-carries-the-sites-files.md`, `2026-12-26-the-site-moves-from-wrangler-to-workerd.md`.

Global reference: [How the app is served](../../app.md#how-the-app-is-served).
