# Dependencies

> **This file owns:** the audit record of each pinned dependency: its version, what was checked, the findings and the fork decision.
>
> **This file does NOT own:** the stack and its major versions (`AGENTS.md`, "Stack").

Tier-1 anchor: `docs/app.md`, "Dependencies".

Only `vite` is recorded so far.
The other direct dependencies are still ranges in `package.json` and have no record here.

## vite 6.4.6

Audited 2026-12-25.
Pinned exactly, the smallest release of the 6 line without [GHSA-p4f5-76q4-ffq7](https://github.com/advisories/GHSA-p4f5-76q4-ffq7).

### What it replaced, and why

`6.1.1` let anyone who could reach a dev server started with `--host` read files outside the project and run code on the computer serving it.
It is a development and build tool, so none of its server code ships to users, but it builds what they download, and the devnet sites serve it to other devices.
Before the change the advisory's injection request returned a file outside the project from this repository's dev server; after it the file stays refused.

### Checks

- Advisories: `pnpm audit` and OSV report none for `vite@6.4.6`, and `pnpm audit` none for the `esbuild`, `rollup`, `fdir` and `tinyglobby` versions it resolves to.
  It does report advisories for `postcss@8.5.3`, which `vite` shares with `tailwindcss` and the project's own `postcss` entry and which this change does not move, and for older `picomatch` versions that other packages resolve to (`vite` uses `4.0.7`).
  The rest of the lockfile still has advisories unrelated to `vite`.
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
