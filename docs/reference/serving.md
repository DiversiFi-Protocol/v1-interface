# Serving the app: app.diversifi.tech and testnet.diversifi.tech

> **This file owns:** the Workers that serve the two sites and their settings, the files each Worker carries, how it answers an address, what a browser may keep, the deploy command and where it runs, and the local server the browser tests visit (`scripts/site-worker.mjs`, `scripts/serve-site.mjs`, `scripts/deploy-site.mjs`).
>
> **This file does NOT own:** the places nobody may transact from and what the app does about them (`country-check.md`), the audit of `workerd` (`dependencies.md`), the hosted devnet, which no Worker serves (`devnet.md`), or the reasoning, which the decision records hold.
>
> **If you find a claim in this file's scope stated somewhere else, the other copy is the one to change.**

Tier-1 anchor: `docs/app.md`, "How the app is served".

Decided in: `docs/decisions/2026-12-28-the-worker-carries-the-sites-files.md`, `docs/decisions/2026-12-26-the-site-moves-from-wrangler-to-workerd.md`.

## The two sites

A Worker is a program Cloudflare runs in front of a site.
Each site is one Worker, `worker/index.ts` with the site's own settings and its own build of the app.
`SITES` in `scripts/site-worker.mjs` holds the settings, and the tests and the deploy both read them there.

| Site                   | Worker                 | Build                | `BYPASS_GEOLOCATION_CHECK` |
| ---------------------- | ---------------------- | -------------------- | -------------------------- |
| app.diversifi.tech     | `v1-interface`         | `pnpm build:mainnet` | `false`                    |
| testnet.diversifi.tech | `v1-interface-testnet` | `pnpm build:testnet` | `true`                     |

- Both have compatibility date 2026-03-10, no compatibility flags, and that one setting (`country-check.md`, "Where the check is on").
- Each answers on a plain route of the `diversifi.tech` zone, `<site>/*`, over a DNS record that exists already.
- Their workers.dev addresses and preview addresses are off, so a page is reachable only at its site's own address.

## The Worker and its files

`siteWorkerModules` in `scripts/site-worker.mjs` turns one build of the app into the Worker's modules:

1. `worker.js`, the main module: `worker/index.ts`, built by Vite.
2. `site-files.js`, generated: `SITE_FILES` (typed by `worker/site-files.d.ts`), which maps each file's address to its data module, its content type, its cache rule and its ETag.
3. One data module for each file of the build, `site/<its path>`, holding its bytes unchanged.

- The mainnet build makes 61 modules, 13,107,920 bytes in all (2026-12-28), against Cloudflare's limit of 64 MiB for a Worker.
- A kind of file with no content type in `scripts/site-worker.mjs` stops the build, so nothing is served with a guessed type.
  Add the kind there.

Plain version: the app's files are packed inside the small program that answers visitors, so the program and the files always go out together.

## How an address is answered

- An address with a file of its own gets the file.
  Every other address gets the app's page, `index.html`, which the app's router then reads, so a link to any page opens and survives a reload.
- `/index.html`, `/index` and `/index/` lead to `/`, and repeated slashes to one, both with a 307 that keeps the query.
- Only `GET` and `HEAD` are answered; anything else gets a 405.
- An address must be written as the file is named: one with needless percent codes, such as `/favicon%2Esvg`, gets the app's page.

| Answer                                        | `Cache-Control`                       | ETag                           |
| --------------------------------------------- | ------------------------------------- | ------------------------------ |
| the app's page                                | `no-store`                            | none (`country-check.md`)      |
| a file under `/assets/`                       | `public, max-age=31536000, immutable` | 32 hex characters of a SHA-256 |
| `/terms-version.json` (`terms-acceptance.md`) | `no-store`                            | 32 hex characters of a SHA-256 |
| any other file, such as fonts                 | `public, max-age=0, must-revalidate`  | 32 hex characters of a SHA-256 |

- Vite names a file under `/assets/` by a hash of its contents, so a browser may keep it for a year: a changed file has a new name.
- A browser whose copy of a file is current gets a 304 with no body.
  Cloudflare marks an ETag weak (`W/`) when it compresses the answer, and the weak form counts as the same.
- Every request runs the Worker, so every file counts toward Cloudflare's limit on requests to a Worker, 100,000 a day on the free plan, over which visitors get an error page.
  Opening the start page or USD Prime's page takes 16 requests on a first visit and 4 on a later one, because the browser keeps the files under `/assets/` (measured 2026-12-28).
  At 16 each, 100,000 requests are about 6,000 first visits a day.

## The deploy command

`pnpm deploy:mainnet` and `pnpm deploy:testnet` run `scripts/deploy-site.mjs`, which stops at the first step that fails:

1. It refuses a build for another network than the site's, and one without `VITE_ALCHEMY_API_KEY`, the key the app reads the blockchain with, reading both as the build will.
   No env file here holds that key: without it every page opens, but none can read a balance, the reserve or a vault.
2. It reads `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, the account's 32-character id, and removes every `CLOUDFLARE_` variable from its environment, so the build it starts is never handed the token.
3. It reads the site's route from Cloudflare, and refuses when the route belongs to another Worker or to none.
4. It builds the app fresh into `dist`, so whatever was there never goes out.
5. It uploads the Worker, its settings and all its modules in one request, which replaces the Worker whole: either all of the new version is live or none of it.
6. It turns the workers.dev and preview addresses off, and stops if Cloudflare does not confirm it.
7. It adds the route if the zone has none for the site.

- `node scripts/deploy-site.mjs <mainnet|testnet> --dry-run` builds and prints what would be sent, with the commit it comes from, and sends nothing; it needs no token, and says so when the blockchain key is missing.
- It prints neither the token nor the account's id, and follows no redirect.
  `CLOUDFLARE_API_BASE_URL` may point it at a stand-in on this computer's loopback address, and nowhere else.
- The upload states every setting, so one added to the Worker in Cloudflare's dashboard is gone after the next deploy.
- The token has to edit the account's Workers and read and edit the zone's Workers routes.

## Where the deploy runs

Workers Builds, Cloudflare's own build service, runs it when `main` changes on GitHub, once for each site, and holds the token itself.

| Setting                  | app.diversifi.tech                       | testnet.diversifi.tech |
| ------------------------ | ---------------------------------------- | ---------------------- |
| Production branch        | `main`                                   | `main`                 |
| Build command            | empty                                    | empty                  |
| Deploy command           | `pnpm deploy:mainnet`                    | `pnpm deploy:testnet`  |
| Builds of other branches | off                                      | off                    |
| `CLOUDFLARE_ACCOUNT_ID`  | the account's id, a plain build variable | the same               |
| `VITE_ALCHEMY_API_KEY`   | the key, a build variable (there today)  | the same               |

- **Not switched over yet (2026-12-28).**
  Cloudflare's settings still name Wrangler, whose settings files are gone from this repository, so they have to be changed before this version of `main` is pushed.
  Until then a push builds and deploys nothing, and the sites stay as they are.
- The first deploy is tried on a throwaway Worker name first, because Cloudflare itself has not yet taken an upload from this script.
- To go back to an earlier version, revert the commit on `main`, or pick the earlier deployment in the Worker's list of deployments in Cloudflare's dashboard.
- There are no preview addresses for other branches.
  `scripts/serve-site.mjs` shows a build as its site would serve it.

Plain version: when a change reaches the main branch, Cloudflare starts our own short script, which builds the site and puts it online.
Nobody else holds the password for that.

## The local server

`node scripts/serve-site.mjs --site <mainnet|testnet> --build <folder> --port <port>` runs the Worker a deploy would upload, over an existing build, in `workerd`, the program Cloudflare itself runs, on 127.0.0.1 only.

- It writes the modules and `workerd`'s settings to `node_modules/.serve-site/<port>`.
- A request's `X-Test-CF-Blob` header, JSON, stands in for what Cloudflare works out from the visitor's address, such as the `country`.
  Only this server reads it; a request without it comes from nowhere known.
- The browser tests that need the Worker visit this server, started by `serveThroughWorker` (`browser-e2e/servers.ts`) (`country-check.md`, "Browser end-to-end tests").

## Browser end-to-end tests

`browser-e2e/deploySite.worker.spec.ts` (`pnpm test:worker`) runs `pnpm deploy:mainnet` against a stand-in for Cloudflare's API on this computer.
It covers: the upload holding, byte for byte, the modules the other Worker tests visit, with the country check on; the workers.dev and preview addresses turned off; a route of another Worker, a refused token, a build for the test network and a build without the blockchain key each ending the deploy with nothing uploaded; and neither credential in what it prints.
The stand-in cannot show that Cloudflare accepts the upload.
