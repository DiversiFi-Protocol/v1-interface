# Dependencies

> **This file owns:** the audit record of each pinned dependency: its version, what was checked, the findings and the fork decision; the packages forced to a version for the packages that use them; the pnpm version they need; and the oldest iPhone version the styles are kept working for.
>
> **This file does NOT own:** the stack and its major versions (`AGENTS.md`, "Stack").
>
> **If you find a claim in this file's scope stated somewhere else, the other copy is the one to change.**

Tier-1 anchor: `docs/app.md`, "Dependencies".

`vite`, `react-router-dom`, `postcss` and `wagmi` are pinned and recorded, and so is every package forced past an advisory for the packages that use it.
So is `workerd`, which only the browser tests that visit the site's Worker run.
The other direct dependencies are still ranges in `package.json` and have no record here.

On 2026-12-26 `pnpm audit` reported no critical and no high advisory for the app's lockfile, and 2 moderate, both for `uuid` (see "Advisories that remain").
Before the earlier forced versions it reported 2 critical and 68 high.
Before the second forced set, the audit reported 19 moderate and 4 low.
After the second forced set it reported 5 moderate and 1 low, and after the wallet update it reports 2 moderate.

Plain version: every known serious hole in the packages this app is made of is closed, and so is every smaller one that has a fix this app can take.
The one left has a fix only in a new major version of `uuid`, and taking it is Stephen's decision.
It is listed below with who could use it.

## vite 6.4.6

Audited 2026-12-25.
Pinned exactly, the smallest release of the 6 line without [GHSA-p4f5-76q4-ffq7](https://github.com/advisories/GHSA-p4f5-76q4-ffq7).

### What it replaced, and why

`6.1.1` let anyone who could reach a dev server started with `--host` read files outside the project and run code on the computer serving it.
It is a development and build tool, so none of its server code ships to users, but it builds what they download, and the devnet sites serve it to other devices.
Before the change, this repository's dev server refused a file outside the project, then served it on the next request once the advisory's injection request had been sent; after the change the file stays refused.

### Checks

- Advisories: `pnpm audit` and OSV report none for `vite@6.4.6`, and `pnpm audit` none for the `esbuild`, `rollup`, `fdir` and `tinyglobby` versions it resolves to.
  The `postcss`, `nanoid`, `source-map-js` and `picomatch` it uses are recorded below.
- Registry signatures verify and match the lockfile's integrity hashes for `vite` and each package version that changed with it, with the Linux x64 binaries of `esbuild` and `rollup` standing for the platform packages.
- Provenance: `vite@6.4.6` was published by the repository's `publish.yml` workflow from tag `v6.4.6`, commit `129b54cb423c69048f6a9b5d5766033c0173ef77`, which is the tag's commit.
  `rollup` and `tinyglobby` have provenance; `esbuild`, `fdir`, `picomatch` and `@types/estree` have none and their contents were not compared with their source.
- Install scripts: `vite` has none.
  `esbuild` runs `postinstall`, as `0.24.2` did; its `install.js` changed only to add the OpenHarmony platform and to handle the WebAssembly package.
- Changes: there is no earlier audit to diff against, and the source diff from `6.1.1` was not read.
  New dependencies are `fdir`, `picomatch` and `tinyglobby`.

### Fork decision

Not forked.
The publisher is the Vite team, releasing from CI with provenance, and stripping a build tool this central would remove little that the project does not call.

| Criterion        | Score  | Evidence                                                                                      |
| ---------------- | ------ | --------------------------------------------------------------------------------------------- |
| Sub-dependencies | medium | `esbuild`, `rollup`, `postcss`, `fdir`, `picomatch`, `tinyglobby` and their platform packages |
| Surface area     | medium | 2.7 MB unpacked before dependencies; only the dev server, preview and build are used          |
| Attack value     | high   | runs during the build and writes what users load next to their wallets                        |
| Author           | high   | established organization, trusted publishing from GitHub Actions                              |

## react-router-dom 7.18.5

Audited 2026-12-26.
Pinned exactly, with the `react-router` 7.18.5 it is built on.
It is the smallest release of the 7 line without a known advisory.

### What it replaced, and why

`7.2.0` had 12 high advisories, and this package ships to every visitor.
Most need server rendering or the router's framework mode, which this app does not use.
Two concern parts a browser-only app does use: slow matching of a crafted address ([GHSA-x8j4-g9rr-8j87](https://github.com/advisories/GHSA-x8j4-g9rr-8j87)) and script execution through a redirect to a crafted address ([GHSA-2w69-qvjg-hvjx](https://github.com/advisories/GHSA-2w69-qvjg-hvjx)).
Here every link and redirect target is an address inside the app, so the second had no way in.

### Checks

- Advisories, signatures and install scripts: as in "Checks on every moved version".
- Provenance: published from the repository's own GitHub Actions; its package names no commit, so the attestation is the only link to the source.
- Changes: read for the parts this app uses.
  Its data router, server code, server components code, vendored `turbo-stream` and CommonJS builds were not read, only searched for suspicious calls.
  No dependency is new; `turbo-stream` and `@types/cookie` are gone.
- Behavior: a redirect to another site's address now throws, and repeated slashes in an address are merged.
  Neither reaches this app's routes.

### Fork decision

Not forked.
Only the attack value is high, and the publisher is credible.

| Criterion        | Score  | Evidence                                                                                                      |
| ---------------- | ------ | ------------------------------------------------------------------------------------------------------------- |
| Sub-dependencies | low    | 3 packages: `react-router`, `cookie`, `set-cookie-parser`; no install scripts                                 |
| Surface area     | medium | 9 of 130 exports used; 43 KB of 201 KB minified reaches the page; 4.8 MB unpacked, mostly server code         |
| Attack value     | high   | runs in every visitor's page beside their wallet; about 53 million downloads a week                           |
| Author           | high   | an established organization's repository with a security policy; released from GitHub Actions with provenance |

## postcss 8.5.26

Audited 2026-12-26.
Pinned exactly, and forced for every package that uses `postcss` 8.
It is the smallest release with the advisories fixed and without the visitor mistake that `8.5.17` introduced, which `8.5.25` and `8.5.26` corrected.

### What it replaced, and why

`8.5.3` read any file a stylesheet's source map comment named ([GHSA-6g55-p6wh-862q](https://github.com/advisories/GHSA-6g55-p6wh-862q), [GHSA-r28c-9q8g-f849](https://github.com/advisories/GHSA-r28c-9q8g-f849)).
It runs only in the build and the dev server, on this project's stylesheets and those of its packages, so using it takes someone who can already change what the build reads.

### Checks

- Advisories, signatures and install scripts: as in "Checks on every moved version".
- Provenance: published from tag `8.5.26`, commit `07b25773f38f77919f2af02ae3e8896b0deb5988`, and all code files equal the source at that commit.
- Changes: read from `8.5.3`.
- Behavior: every stylesheet of the project comes out of the production steps the same as before.

### Fork decision

Not forked.
Only the attack value is high, and stripping would remove almost nothing.

| Criterion        | Score  | Evidence                                                                                   |
| ---------------- | ------ | ------------------------------------------------------------------------------------------ |
| Sub-dependencies | low    | 3 packages: `nanoid`, `picocolors`, `source-map-js`; no install scripts                    |
| Surface area     | low    | 218 KB unpacked, nearly all of it the parser, plugin runner and printer the build uses     |
| Attack value     | high   | runs during the build and writes the styles users load; about 456 million downloads a week |
| Author           | medium | one npm maintainer, but released from GitHub Actions with provenance                       |

## wagmi 2.14.16

Audited 2026-12-26.
Pinned exactly, not as a range: a range such as `^2.14.16` would let the lockfile take 2.17.1 or later, and both 2.17.1 and 2.19.5, the release the range resolves to today, bring `zod` 3.22.4 through `@reown/appkit-wallet`, whose high advisory is fixed only in zod's new major line (4.6.6).
Both were resolved in scratch lockfiles on 2026-12-26.

### What it replaced, and why

`^2.14.11` locked `wagmi` 2.14.11, which brought `@wagmi/connectors` 5.7.7 and WalletConnect 2.17.0 with the holes that the wallet update closed.
Version 2.14.16 brings `@wagmi/connectors` 5.7.12, which brings WalletConnect 2.19.2, the version that has neither the `elliptic` nor the `@stablelib/ed25519` hole.

### Checks

- Advisories: OSV and `pnpm audit` report none for `wagmi@2.14.16`.
- Registry signature verifies, and the lockfile hash equals the archive that was checked.
- Provenance: published with npm provenance.
- Install scripts: none.
- Changes: the version and dependency moves were read in the lockfile's diff.
  The package's own code was read only in the saved diff from 2.14.11, which shows the version number and one new experimental hook, `useWaitForCallsStatus`.
  The app imports about a dozen hooks and functions from it (`useAccount`, `useReadContract`, `useReadContracts`, `usePublicClient`, `useWalletClient`, `useSignMessage`, `useChainId`, `useSwitchChain`, `useDisconnect`, `createConfig`, `http` and `WagmiProvider`), plus the `injected` connector and the chain list.

### Fork decision

Not forked in this change, and the decision is Stephen's.
The app depends on its hooks, and the attack value is high, since it runs in every visitor's page beside their wallet.
The scores below make a case for a fork, which is a follow-up for Stephen to decide, as the `uuid` entry is.

| Criterion        | Score  | Evidence                                                                                                                                                                                                                                              |
| ---------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sub-dependencies | high   | 298 of the 880 package versions in the lockfile are reached through `wagmi`, and 222 of those no other part of the project reaches, wagmi itself included: `@wagmi/core`, `@wagmi/connectors`, `viem` 2.23.2, WalletConnect 2.19.2 and their packages |
| Surface area     | medium | about a dozen hooks and functions, one connector and the chain list; the rest of the package is unused                                                                                                                                                |
| Attack value     | high   | runs in every visitor's page beside their wallet, and asks it for accounts and signatures                                                                                                                                                             |
| Author           | high   | published with npm provenance from the maintainers' repository                                                                                                                                                                                        |

The 222 keeps ConnectKit as part of the app, since the app ships it; leaving ConnectKit out as well gives 256.
Both counts come from the lockfile's snapshot dependencies, with `wagmi`, `@wagmi/connectors` and `@wagmi/core` not walked from the rest of the project.
`@wagmi/connectors` names `@coinbase/wallet-sdk` by its alias `cbw-sdk`, and the count follows that alias; a walk that misses it finds 25 fewer versions.

## workerd 1.20261217.1

Audited 2026-12-28.
Pinned exactly, the version the pinned Wrangler ran, so the tests stay on the runtime they ran on.
Cloudflare runs the same program, and `scripts/serve-site.mjs` runs the site's Worker in it for `pnpm test:worker` and for the `jurisdiction`, `testnet-build` and `mainnet-build` projects of `pnpm test:browser` (`serving.md`, "The local server").
Decided in: `docs/decisions/2026-12-26-the-site-moves-from-wrangler-to-workerd.md`.

### What it replaced, and why

`wrangler` 4.176.2 and the 82 packages it brought, which had a package file and a lockfile of their own in `browser-e2e/wrangler/`.
The Wrangler that Cloudflare's build brought deployed the sites; `scripts/deploy-site.mjs` replaces it and uses no package but `vite`.

### Checks

- Tree: the lockfile gains six entries, `workerd` and its program for each of five kinds of computer, of which one is installed: two packages, 154 MB on Linux x64, nearly all of it the program.
- Advisories: OSV reports none for `workerd` or for its Linux x64 and macOS Arm programs, and `npm audit` none for the two installed.
- Registry signatures verify for `workerd` and its macOS Arm program, and the registry's integrity hashes match the lockfile's.
- Provenance: `workerd` and both of those programs were built by `cloudflare/workerd`'s own `release.yml` workflow on `main`, at commit `12d79f4236ce9115700f348e7fb9dbd31246c6fc`, on GitHub's computers.
- Install script: one, read whole.
  It links the program for this computer into place and runs it once for its version.
  Only where the install left that program out does it fetch the same version from the npm registry.
- Reach: it runs on the computer that runs the tests, serving this project's own build on 127.0.0.1.
  Nothing of it is in the app or in what a deploy uploads, and a deploy never runs it or shows it the Cloudflare token.
- Changes: Wrangler's audit covered the same version; the program's source was not read.

### Fork decision

Not forked.
The size is the runtime itself, so a fork could only rebuild it, in place of a release process that proves where the program came from.

| Criterion        | Score  | Evidence                                                                                     |
| ---------------- | ------ | -------------------------------------------------------------------------------------------- |
| Sub-dependencies | low    | one, its own program for this computer, from the same release                                |
| Surface area     | medium | one compiled program of a whole runtime; the tests use one Worker and one address of it      |
| Attack value     | medium | runs on a developer's computer during install and tests; every Wrangler user installs it too |
| Author           | high   | Cloudflare, releasing from its own repository with provenance                                |

## Packages forced to a version

These packages are not in this project's own dependency list.
Other packages bring them in, and those packages' current releases, or the versions this project holds them at, still accept the versions with holes.
`pnpm.overrides` in `package.json` gives each one an exact version.

- They work only with pnpm 9, so `packageManager` in `package.json` names 9.15.9, and pnpm 10, 11 and 12 switch to it on their own in this project.
  Without that line, pnpm 10 refuses the lockfile in a frozen install, and pnpm 11 and 12 no longer read the `pnpm` part of `package.json`: they refuse a frozen install too, and a plain install drops every forced version and the patches.
  pnpm 11 still prints that it ignores the `pnpm` part, before it switches.
  Moving to a newer pnpm means moving the forced versions and the patches to where it reads them, in the same change.
- An entry names the major version it replaces, so a package that asks for another major version is left alone.
- An entry can also hold a package back: after upgrading a package from the "Used by" column, check whether it asks for a newer version itself, and drop the entry if it does.
- Each version is the smallest in its line that has no known advisory, counting advisories that only the package's own repository has published, and without a mistake that a later release corrects for what this project uses.
  Each has no known advisory in the lockfile today.
  Several lines skip a version for that reason: `minimatch` 3.1.4 made ESLint skip subfolders for a pattern like `src/**/*.ts`, `h3` 1.15.9 rewrote request addresses, `cross-spawn` 7.1.1 broke some Windows batch files, `lodash` 4.18.0 was withdrawn by its authors, `minimatch` 11.0.8 and 11.0.9 keep a low advisory that 11.0.10 fixes, `minimatch` 11.0.10 to 11.0.24 keep advisories that only the package's repository has published, and `minimatch` 9.0.6 to 9.0.8 ask for another major version of `brace-expansion`.

Plain version: some packages bring in other packages that have holes.
This list tells the installer to use the repaired version of each one.

### Packages whose code can reach a visitor's browser

| Package                                                 | From                                                                       | To      | Used by                                                                                                                                                            | Who could reach the hole here                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------- | -------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sha.js`                                                | 2.4.11                                                                     | 2.4.12  | the Coinbase wallet package                                                                                                                                        | critical: a crafted object could make a hash ignore what came before it; the wallet package hashes text only, so no visitor or site could pass one                                                                                                                                                                                                                                                                                                                                                                                        |
| `decode-uri-component`                                  | 0.2.2                                                                      | 0.5.1   | `query-string`, in WalletConnect                                                                                                                                   | whoever supplies a pairing address could freeze the page that reads it; this app makes its own addresses                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `socket.io-parser`                                      | 4.2.4                                                                      | 4.2.7   | the MetaMask package's relay connection                                                                                                                            | the relay server could fill the page's memory                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `lodash`                                                | 4.17.21                                                                    | 4.18.1  | `recharts`, which no source file imports; ConnectKit's styling; an import sorter                                                                                   | only code calling its `template` function, which none of the project's own code does                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `defu`                                                  | 6.1.4                                                                      | 6.1.5   | `unstorage`, through `h3`                                                                                                                                          | server code; not loaded in the browser                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `h3`                                                    | 1.15.1                                                                     | 1.15.10 | `unstorage`, WalletConnect's storage                                                                                                                               | server code; not loaded in the browser                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `ws` 7                                                  | 7.5.10                                                                     | 7.5.16  | WalletConnect's relay connection                                                                                                                                   | only a Node program; browsers use their own WebSocket                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `ws` 8                                                  | 8.17.1, 8.18.0                                                             | 8.23.4  | `viem`, `isows`, the MetaMask package                                                                                                                              | only a Node program; browsers use their own WebSocket                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `bn.js`                                                 | 5.2.1                                                                      | 5.2.3   | `@coinbase/wallet-sdk` 3.9.3, which the Coinbase connector loads only when asked for version 3 or headless mode                                                    | moderate: `maskn(0)` leaves a number whose `toString` and `divmod` loop forever; reaching it needs a caller that masks by zero bits, and the callers were not read; ConnectKit asks for neither mode, so visitors do not load this copy                                                                                                                                                                                                                                                                                                   |
| `@metamask/sdk` and `@metamask/sdk-communication-layer` | 0.32.0                                                                     | 0.33.1  | nothing in the page: ConnectKit does not import the MetaMask connector                                                                                             | moderate: 0.32.0 could install the hijacked `debug` 4.4.2 ([GHSA-qj3p-xc97-xw74](https://github.com/advisories/GHSA-qj3p-xc97-xw74)); 0.33.1 adds an analytics package that sends to a MetaMask address when the SDK runs, and this app does not load it                                                                                                                                                                                                                                                                                  |
| `es-toolkit`                                            | not in the second forced set; WalletConnect 2.19.2 asks for exactly 1.33.0 | 1.53.1  | `@walletconnect/core` and `@walletconnect/universal-provider`, which list it but carry their own copies of the few functions they use and never import the package | high: `universal-provider` 2.19.2's copy of the merge function lets a `__proto__` key in a wallet's session namespaces pollute `Object.prototype` ([GHSA-cjcq-mj39-74pj](https://github.com/toss/es-toolkit/security/advisories/GHSA-cjcq-mj39-74pj), fixed in 1.39.4); reached, so `universal-provider` is patched (`patches/@walletconnect__universal-provider@2.19.2.patch`). The template hole ([GHSA-mc5p-3gj7-h877](https://github.com/advisories/GHSA-mc5p-3gj7-h877)) is not reached: the page never calls the template function. |

The Coinbase connector uses its newer SDK, 4.3.0, unless it is asked for version 3 or headless mode.
ConnectKit asks for neither, so visitors load 4.3.0, which has no `bn.js`; the `bn.js` 5 copy belongs to the version 3 SDK, which is installed but not loaded.
`@babel/runtime` 7.26.10, `semver` 7.8.6 and `bn.js` 5 are installed but not loaded by visitors' pages: ConnectKit imports only the Coinbase, WalletConnect, injected and Safe connectors, and none of those imports the MetaMask packages, which depend on `@babel/runtime` and `semver`.
As far as those imports show, no visitor's page loads them.

`decode-uri-component` crosses a version line its user did not ask for, because no 0.2 release has the fix.
The fixed release is an ES module, and `query-string` 7.1.3 loads it with `require`, which returns the module instead of the function.
In the dev server every WalletConnect pairing address then fails with "decodeComponent is not a function".
`patches/query-string@7.1.3.patch` takes the function out of the module, and pnpm applies it on install.
A visible difference: a `+` after the `#` of an address is no longer read as a space, which WalletConnect does not use.
Remove the patch and the entry together once WalletConnect stops using `query-string` 7.

Plain version: the repaired package is packed differently, so the package that uses it could not find it.
A one-line change shows it where to look.

`@walletconnect/universal-provider` 2.19.2 carries an old copy of es-toolkit's merge function, which copies a wallet's session namespaces into the app's state.
A session whose `eip155` chains hold an object with a `__proto__` key can write into `Object.prototype`, which every object in the page inherits from.
`patches/@walletconnect__universal-provider@2.19.2.patch` makes that copy skip the `__proto__` key, in both `dist/index.es.js` and `dist/index.cjs.js`: each file is one long line, so the patch replaces each whole line with the same line plus a `.filter(...)` on the list of keys.
The patch is recorded in `pnpm.patchedDependencies`, and pnpm applies it on install.
The copy is patched, not the version: es-toolkit 1.39.4 fixes the same merge, but `universal-provider` 2.19.2 carries its own copy and asks for es-toolkit 1.33.0 exactly.
Moving `universal-provider` to 2.23.4 was not taken: it is a different WalletConnect release that this change did not audit.
Remove the patch and the entry together once `@walletconnect/universal-provider` moves to a version that carries the fix.
On 2026-12-26 a session with a `__proto__` key inside `chains`, run through the namespace merge of each build, left `Object.prototype` unchanged with the patch in place and changed it without the patch; an ordinary session merged fully in both builds.
The builds were the CommonJS file that Node loads and the ES file bundled for a browser with esbuild, which is what Vite serves.

`dist/index.umd.js` in the same package is not patched: the package's exports send Node to the CommonJS file and bundlers to the ES file, so neither loads the UMD file.

Plain version: a wallet can send data that tricks the page's copy of a merge function into changing a base object that every other object shares.
The patch makes that copy skip the one key that does it.

### Packages used only by the build, the checks and the formatter

None of these ship to visitors.
Reaching their holes takes someone who can already change this repository, one of its packages or the settings of the computer running the tool.
They matter because the same computer writes what visitors download.

| Package                   | From                                        | To           | Used by                                                                                                                             | The hole                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------- | ------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `cross-spawn`             | 7.0.6                                       | 7.1.2        | ESLint                                                                                                                              | critical, Windows only: a crafted command or argument runs another command                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `brace-expansion`         | 1.1.11                                      | 1.1.22       | `minimatch` 3                                                                                                                       | a crafted file pattern stalls or crashes the tool                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `minimatch`               | 3.1.2                                       | 3.1.5        | ESLint                                                                                                                              | a crafted file pattern stalls or crashes the tool                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `minimatch` 11            | not in the first forced set                 | 11.0.25      | `typescript-eslint` 8.77.0's parser                                                                                                 | moderate: three advisories that only the package's repository has published, [GHSA-p9q2-3w37-w9wr](https://github.com/isaacs/minimatch/security/advisories/GHSA-p9q2-3w37-w9wr), [GHSA-69rp-mmxg-f33g](https://github.com/isaacs/minimatch/security/advisories/GHSA-69rp-mmxg-f33g) and [GHSA-x3pc-7mcg-p4r2](https://github.com/isaacs/minimatch/security/advisories/GHSA-x3pc-7mcg-p4r2); low: [GHSA-49wm-jrhm-7jr8](https://github.com/isaacs/minimatch/security/advisories/GHSA-49wm-jrhm-7jr8) and [GHSA-2mvf-44v5-7m6v](https://github.com/isaacs/minimatch/security/advisories/GHSA-2mvf-44v5-7m6v); 11.0.10 keeps all five, and 11.0.25 is the first 11 release without any of them, so it is pinned |
| `picomatch`               | 2.3.1, 4.0.2 (before the second forced set) | 2.3.2, 4.0.7 | 2.x through Tailwind's file watcher (`anymatch`, `micromatch`, `readdirp`) and `fast-glob`; 4.x through Vite (`tinyglobby`, `fdir`) | moderate: a crafted pattern with POSIX character classes is accepted through method injection ([GHSA-3v7f-55p6-f55p](https://github.com/advisories/GHSA-3v7f-55p6-f55p)); high: a crafted extglob quantifier makes matching take catastrophic backtracking time, a denial of service ([GHSA-c2c7-rcm5-vvqj](https://github.com/advisories/GHSA-c2c7-rcm5-vvqj)); both are fixed in the forced versions, and the holes reach 2.3.1 and earlier, and 4.0.3 and earlier                                                                                                                                                                                                                                         |
| `browserslist`            | 4.24.4                                      | 4.28.7       | Autoprefixer, Babel                                                                                                                 | a crafted statistics file or many different queries crash the tool                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `flatted`                 | 3.3.3                                       | 3.6.1        | ESLint's cache                                                                                                                      | a crafted cache file crashes the tool or changes built-in objects                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `js-yaml`                 | 4.1.0                                       | 4.3.3        | ESLint, configuration readers                                                                                                       | a crafted settings file stalls the tool                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `immutable`               | 5.1.3                                       | 5.1.8        | `sass`                                                                                                                              | crafted data stalls the tool or changes built-in objects                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `nanoid`                  | 3.3.8                                       | 3.3.18       | `postcss`                                                                                                                           | a caller asking for an id of zero, negative or huge length never gets an answer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `source-map-js`           | 1.2.1                                       | 1.2.2        | `postcss`, `sass`                                                                                                                   | a crafted source map stalls the build                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `@babel/core`             | 7.26.9                                      | 7.29.6       | `@vitejs/plugin-react`                                                                                                              | low: compiling crafted code can read a source map from the computer running it, when the input controls the source map link                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `semver` 6                | 6.3.1                                       | 6.3.2        | Babel (`@babel/core`)                                                                                                               | moderate: a crafted version range with many `v` or `=` characters takes quadratic time                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `semver` 7                | 7.7.1                                       | 7.8.6        | `typescript-eslint`'s parser (its `@typescript-eslint/typescript-estree`)                                                           | moderate: a crafted version range with many `v` or `=` characters takes quadratic time; whether the rules parse a range from outside the project was not read                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `@eslint/plugin-kit`      | 0.2.7                                       | 0.3.4        | ESLint, whose own range is `^0.2.7`, so 0.3.4 is outside it; the lint and type-check runs are the checks that it works              | low: a crafted config comment makes ESLint's parser take a long time                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `ajv`                     | 6.12.6                                      | 6.14.0       | ESLint                                                                                                                              | moderate: a crafted pattern with the `$data` option enabled; whether ESLint turns that option on was not read                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `yaml`                    | 2.7.0                                       | 2.8.3        | Tailwind's config loader (`postcss-load-config`)                                                                                    | moderate: a deeply nested YAML document overflows the stack; only the project's own config files are read                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `@humanfs/node`           | 0.16.6                                      | 0.16.8       | ESLint                                                                                                                              | moderate: a copy follows a symlink in the source tree and copies a file from outside it; ESLint's use of the copy was not read                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `postcss-selector-parser` | 6.1.2                                       | 6.1.6        | Tailwind                                                                                                                            | moderate and low: a crafted selector takes quadratic time; only the project's own stylesheets are parsed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

### Packages that moved with them

- Newer: `crossws` 0.3.5, `electron-to-chromium` 1.5.515, `node-mock-http` 1.0.5, `node-releases` 2.0.71, `update-browserslist-db` 1.4.1, `destr` 2.0.5 and `ufo` 1.6.4.
- New beside an older copy that others still use: `caniuse-lite` 1.0.30001835, `debug` 4.4.3 and `isarray` 2.0.5.
- New: `baseline-browser-mapping` 2.11.46 for `browserslist`, `to-buffer` 1.2.2 and `typed-array-buffer` 1.0.3 for `sha.js`.
- The Babel 7.29 line that `@babel/core` 7.29.6 needs: `@babel/code-frame` 7.29.20, `@babel/compat-data`, `@babel/generator`, `@babel/helper-*`, `@babel/parser`, `@babel/template`, `@babel/traverse` and `@babel/types`, plus `@babel/helpers` 7.29.20 and `@jridgewell/*`, `@eslint/core` 0.15.2, `@humanfs/core` 0.19.2 and `@humanfs/types` 0.15.0.
  Older 7.26 copies of `@babel/code-frame`, `@babel/generator`, `@babel/parser`, `@babel/template`, `@babel/traverse` and `@babel/types` remain in the lockfile beside them, used by other packages.
  Gone: `@ampproject/remapping` 2.3.0, `@humanwhocodes/retry` 0.3.1 and `cssesc` 3.0.0, which `postcss-selector-parser` 6.1.2 needed and 6.1.6 does not; `@humanwhocodes/retry` 0.4.2 was already in the lockfile.
- `typescript-eslint` 8.77.0, a direct dependency moved inside its `^8.22.0` range, with its `@typescript-eslint/*` 8.77.0 packages, `@eslint-community/*`, `@isaacs/nonrecursive-glob-match`, `eslint-visitor-keys` 5.0.1, `ignore` 7.0.18, `ts-api-utils` 2.5.0, `balanced-match` 4.0.4 and `brace-expansion` 5.1.6.
  Its dependencies that other packages also use, such as `preact`, `tslib` and `wonka`, stay at the versions the lockfile had before the second round.
- `sucrase` 3.35.1, inside Tailwind's `^3.35.0`, no longer uses `glob`, so `glob` 10, `minimatch` 9 and `brace-expansion` 2 are gone from the lockfile.
- `bn.js` 5.2.3 replaces the 5.2.1 copy, and `semver`, `yaml`, `ajv` and `postcss-selector-parser` replace theirs, each in place.
  The 4.12.1 copy is gone with `elliptic`, which the wallet update removed.
- The wallet update, which moved 25 versions in and 42 out: `wagmi` 2.14.16 (pinned exactly, since a range would let the lockfile take a newer release), `@wagmi/connectors` 5.7.12, `@wagmi/core` 2.16.7, `@walletconnect/*` 2.19.2 (`ethereum-provider`, `core`, `sign-client`, `types`, `universal-provider`, `utils`, `relay-auth` 1.1.0, `jsonrpc-ws-connection` 1.0.16), `@metamask/sdk` and `@metamask/sdk-communication-layer` 0.33.1, `@metamask/sdk-install-modal-web` 0.32.1, the new `@metamask/sdk-analytics` 0.0.5, `es-toolkit` 1.53.1, `viem` 2.23.2, `openapi-fetch` 0.13.8, `openapi-typescript-helpers` 0.0.15, `@noble/curves` 1.8.0, `@noble/hashes` 1.7.0, `base-x` 5.0.1, `bs58` 6.0.0, `debug` 4.3.4 and `ms` 2.1.2.
  Gone: `elliptic`, `bn.js` 4, `brorand`, `hash.js`, `hmac-drbg`, `minimalistic-*`, `lodash.isequal`, the `@stablelib/*` 1.0 copies, the MetaMask 0.32.0 and WalletConnect 2.17.0 packages, `wagmi` 2.14.11, `@wagmi/connectors` 5.7.7, `@wagmi/core` 2.16.4, and the older `destr` 2.0.3 and `ufo` 1.5.4 copies.

## SVGO, removed

`@svgr/plugin-svgo` shrank SVG files imported as components, and brought `svgo` and `domutils` with five high advisories between them.
`svgo` 3.3.5 has its own fixes, but it brings in `domutils` 3, which has none.
The fixed `domutils` 4 is an ES module that needs a newer Node version than `.nvmrc` names.
No source file imports an SVG as a component today; they are served from `public/` as they are.
So the plugin and its settings in `vite.config.ts` are gone, with the 15 packages only it used.
An SVG imported as a component still works, without being shrunk.

Plain version: a tool that made some pictures smaller had holes and nothing used it, so it was removed.

## The oldest iPhone version the styles are kept working for

`browserslist` in `package.json` is `defaults` and iOS Safari from 15.6.
Only Autoprefixer follows it, when it adds the older spellings of style rules; scripts follow Vite's own default target, as `vite.config.ts` sets none.
Only the iOS entry is held: `defaults` still moves with the browser data, so an upgrade can drop any other old browser from it.
The iOS entry is there because of that: with the newer data `defaults` starts at iOS 18.5, and the balance button's dotted underline lost the form older iPhones need (`-webkit-text-decoration`).
15.6 is the oldest version the previous data covered.
Lower or raise it on purpose, not through a package upgrade.

## Checks on every moved version

Done on 2026-12-26 for each version named in this file as of the first forced set, except `vite`'s, which has its own record.
The second set has its own bullet below.

- Advisories: `pnpm audit` and OSV for all 895 package versions in the lockfile.
  The first round also checked the advisories that each moved package's own repository has published, where the registry names one.
  The last source mattered: advisories for `ws`, `js-yaml`, `flatted` and `brace-expansion` were not yet in the first two.
- Install scripts: none runs `preinstall`, `install` or `postinstall`.
  `cross-spawn`, `glob` and `minimatch` 9 have a `prepare` script, which does not run for a package installed from the registry.
- Registry signatures verify for every one, and each lockfile hash equals the archive that was checked.
- Published by the repository's own release job, with provenance: `postcss`, `react-router`, `react-router-dom`, `nanoid`, `browserslist`, `caniuse-lite`, `electron-to-chromium`, `node-releases`, `update-browserslist-db`, `baseline-browser-mapping`, `immutable` and `socket.io-parser`.
- The others were published from a person's account, and their contents were compared with the tagged source:
  - The same: `brace-expansion`, `cross-spawn`, `debug`, `decode-uri-component`, `flatted`, `isarray`, `minimatch` 3, `picomatch`, `sha.js`, `source-map-js`, `to-buffer`, `typed-array-buffer` and both `ws` lines.
  - The same after building the source: `glob`, `minimatch` 9, and `defu`, `destr` and `ufo` apart from their export lines.
  - `h3`: 1.15.9 was built and differs only in names the bundler chose; the two changed places in 1.15.10 were read.
  - `lodash`: `lodash.js` is the same; the separate function files and the minified file were not reproduced, and the tagged commit is not the one the package names.
  - Not reproduced: `js-yaml`'s `dist/` files, `crossws` and `node-mock-http`.
- Changes since the version before: read for each package's main code, with nothing suspicious found.
  Not read: type files, source maps and minified copies, most CommonJS duplicates, and the parts of `react-router` named in its record.
  The data packages (`caniuse-lite`, `electron-to-chromium`, `node-releases`) were checked for anything but data, not line by line.
- Round of the second forced set, on 2026-12-26: the 53 versions the second round added to the lockfile, which include the `typescript-eslint` family, `sucrase` 3.35.1 and the Babel 7.29 line listed above.
  `bn.js` 4.12.3 has since left the lockfile with the wallet update.
  Advisories: `pnpm audit` on the lockfile, and OSV's npm data for each of the 53 versions, which report none. Registry signatures: all 53 verify against the registry's published keys.
  On 2026-12-26 the published advisories of the repositories behind these versions were read; apart from `minimatch`, which the minimatch pin round moved to 11.0.25, none covers a version in use.
  One older copy is in the lockfile: `@babel/generator` 7.26.9 (GHSA-3fx7-qvcv-cffr, high, only when printing minified JSX), used by the import sorter; it was in the lockfile before the second forced set.
  Integrity: all 53 lockfile hashes equal the registry's.
  Provenance: 39 have it; 14 do not: `@babel/runtime`, `@humanfs/core`, `@humanfs/node`, `@humanfs/types`, the three `@jridgewell` packages, `ajv`, `balanced-match`, both `bn.js` versions, `postcss-selector-parser`, `sucrase` and `yaml`.
  Contents against source, for those 14: the published source files equal the files at the tagged commit for `ajv`, `balanced-match`, `yaml` and `postcss-selector-parser`.
  For `@humanfs/core`, `@humanfs/node`, `@humanfs/types`, `@jridgewell/gen-mapping`, `@jridgewell/trace-mapping`, and `bn.js` 4.12.3 and 5.2.3, every file the published package shares with its tag is equal, except one release date in `@humanfs/types`' `CHANGELOG.md`; built output and files that only one side has were not compared.
  `@jridgewell/remapping` was not compared with its tag.
  `@babel/runtime` differs from its tag only in `README.md`; its 230 generated files were not reproduced.
  `sucrase` has no tag for 3.35.1.
  Built files, such as `dist/` and `lib/` outputs, were not compared with their source.
  Install scripts: none runs `install` or `postinstall`; `prepare` runs on some of the 53, which registry installs do not run.
  Changes read: `bn.js` 4.12.1 to 4.12.3 adds a length check in two places, and 5.2.1 to 5.2.3 adds the same two checks and two README notes, with nothing else changed.
  `semver` 7.7.1 to 7.8.6 changes range parsing, prerelease matching and the `inc` command; its changed hunks were read, not every file.
  `semver` 6.3.1 to 6.3.2 replaces the comparator trimming with a linear scanner; it was read, and a test of 300,000 random strings against 6.3.1 showed only whitespace differences.
  `sucrase` 3.35.1, `ajv` 6.14.0 (a new `regExp` option, with an invalid `$data` pattern now a failed check, not an exception), `yaml` 2.8.3 (a nesting guard and a cache for aliases), `postcss-selector-parser` 6.1.6 (a nesting-depth limit, and its `cssesc` copy vendored) and `@babel/runtime` 7.26.10 were read in part, with nothing suspicious found.
  The Babel 7.29 line, sixteen packages, was read in part: `@babel/core` 7.29.6 now refuses an input source map outside its package root, and the parser, generator and types diffs were scanned by changed function name, not read line by line.
  The typescript-eslint family and the ESLint helpers, twenty-three packages, were read in part.
  `@typescript-eslint/typescript-estree` 8.77.0 adds an experimental native backend that is off by default; it can run code named in a tsconfig only when a project opts in, and an environment variable can switch the backend for a CI job.
  Its optional peers, `@typescript/native` and `tsrs`, are not installed by the lockfile.
  OSV returned no advisories for any of the 23 new versions in that family.
  New to the lockfile, and read in part: `@babel/helper-globals`, `@humanfs/types`, `@isaacs/nonrecursive-glob-match`, `@jridgewell/remapping`, `@typescript-eslint/project-service` and `@typescript-eslint/tsconfig-utils`.
  Each was read through its runtime files and found to make no network call, spawn no process, and run no install script; the `@isaacs` entry points were checked by grep and comparison, and `@humanfs/types` was read for its first 77 lines and grepped for the rest.
  Not read: the large generated files, and the native backend modules, which only the opt-in path loads.
- Round of the wallet update, on 2026-12-26: the 25 versions it added.
  Advisories: OSV has none for any of the 25, and `pnpm audit` reports only `uuid`.
  On 2026-12-26 the published advisories of the repositories behind these versions were read; none covers a version in use.
  Five packages name no repository in the registry data, so no repository advisory could be read for them: `@metamask/sdk-analytics`, and WalletConnect's `core`, `sign-client`, `types` and `utils`.
  Registry signatures verify for all 25, and each lockfile hash equals the archive that was checked.
  Provenance: 5 have it (`@wagmi/connectors` 5.7.12, `@wagmi/core` 2.16.7, `es-toolkit` 1.53.1, `viem` 2.23.2 and `wagmi` 2.14.16); 20 do not.
  Install scripts: none of the 25 has a `preinstall`, `install`, `postinstall` or `prepare` script in its registry metadata.
  The contents of the 20 without provenance were not compared with their source.
  Changes read, in part: WalletConnect's `core`, `sign-client`, `utils`, `universal-provider`, `types`, `ethereum-provider`, `relay-auth` and `jsonrpc-ws-connection`; `wagmi` 2.14.16 (the version number and one new experimental hook, `useWaitForCallsStatus`, in the saved diff from 2.14.11); `@wagmi/connectors` 5.7.12 (versions and dependency moves); `@wagmi/core` 2.16.7 (account-null handling, `waitForCallsStatus`, the `eth_simulateV1` types); `@metamask/sdk` and its communication layer 0.33.1 (the analytics package, and a stable anonymous id); `@metamask/sdk-install-modal-web` 0.32.1 (assets); `ms` 2.1.2 (metadata); and `@noble/curves` 1.8.0 (type-level changes).
  Read in part, in a second read: `bs58` and `base-x` (the codec itself, in full), `openapi-fetch`, `openapi-typescript-helpers`, `es-toolkit` (the files on its default import path), `@noble/hashes` (its entry points and the files on the default path), `debug` and `ms`.
  `viem` 2.23.2, the second copy beside the app's 2.23.4, was compared: only `@walletconnect/utils` imports it, and only `recoverAddress`.
  The 19 files that function needs equal the app's 2.23.4 files, except one that differs only in its version string.
  Not read in this change: the rest of `es-toolkit` and `@noble/hashes`, whose other files are re-exports or outside the default path.
  A pattern scan of the 25 found network addresses only in comments, except the MetaMask analytics endpoint, which the app does not load.
- Round of the `minimatch` pin, on 2026-12-26: `minimatch` 11.0.25, which replaces 11.0.10 in the lockfile.
  Advisories: `pnpm audit` reports none for it.
  The five repository advisories that 11.0.10 has are listed in the `minimatch` 11 row; each one's range ends before 11.0.25.
  Registry signature verifies, the lockfile integrity equals the archive's, and provenance is present.
  Install scripts: none runs `preinstall`, `install` or `postinstall`; its `prepare` script builds the package only for an install from a git source, which registry installs do not run.
  Its dependencies, `brace-expansion` 5.1.6 and `@isaacs/nonrecursive-glob-match` 1.1.13, are already in the lockfile.
  Changes read, in part: the 452-line diff of the CommonJS `index.js` against 11.0.10, covering option handling, cache weight, brace and path limits, the pattern parser and the Windows path checks, and the `escape` and `assert-valid-pattern` changes.
  The package has no network, process or eval call; the only environment read is the test platform override.
  Not read: the ESM copy of `index.js`, which was only scanned for network, process and eval calls, and the type and source-map files.

## Advisories that remain

None is critical or high.
Who can reach it is judged from the advisory's text and the packages that use it; the packages' own callers were not read, only the import lists of ConnectKit and `@wagmi/connectors`.
It has no fix this app takes today: the fix is a new major line that the MetaMask packages do not ask for, and taking it changes the API those packages call, so it is a decision for Stephen.

| Package                | Severity | Who could reach it here, and the fix                                                                                                               |
| ---------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `uuid` 8.3.2 and 9.0.1 | moderate | in the MetaMask packages: only a caller that passes its own buffer. The fix is uuid 11.1.1, a new major line the MetaMask packages do not ask for. |

The parent releases were read from the registry on 2026-12-26.
`@metamask/sdk` 0.34.0, the newest, and `@metamask/sdk-communication-layer` 0.33.1, the newest, both ask for `uuid` `^8.3.2`.
`uuid` 9.0.1 comes in through two parents: `@metamask/utils` 9.3.0, through `@metamask/rpc-errors` 6.4.0, and `@metamask/utils` 8.5.0, through `@metamask/providers` 16.1.0 and the `@metamask/json-rpc-engine` and `@metamask/json-rpc-middleware-stream` packages.
Every `@metamask/utils` release from 8.4.0 to 12.0.0 asks for `uuid` `^9.0.1`, including 11.4.2, which `@metamask/rpc-errors` 7.0.3 asks for.
The releases from 7.0.0 to 8.3.x ask for no uuid, and 12.0.1 and later ask for none too, but they are the 12 line, a new major line.
Going back before 8.4.0 would not clear the advisory, because the SDK itself asks for `uuid` `^8.3.2`.
So no parent release clears the advisory without a new major line in the MetaMask packages.

Plain version: the one hole left is in the `uuid` package that the MetaMask packages use.
Its fix is a new major version, and choosing that is Stephen's decision.
