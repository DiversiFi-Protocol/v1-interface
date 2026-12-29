# DiversiFi v1-interface

## Documentation

- `docs/app.md` is the global reference document; read it first, then only the `docs/reference/` files its "Detail:" lines name (index: `docs/reference/index/`; to find a symbol, grep `docs/reference/`). Design decisions are in `docs/decisions/`; search `docs/reference/rejected-proposals/` before proposing a design change.
- Docs follow the `documentation` skill (`~/.agents/skills/documentation/SKILL.md`).
- Record a decision Stephen makes or overrides in `docs/decisions/` and the doc entry it shapes, and a behavior change in the `docs/reference/` file that owns it. Edit this file only when one of its rules stops being true.

## Stack

React 19 + TypeScript 5.7 + Vite 6 | Wagmi 2 + Viem + ConnectKit | TanStack Query 5 + Redux Toolkit | TailwindCSS 3 + Radix UI | React Router v7 | pnpm

## Providers (nesting order in main.tsx)

`Redux` → `PersistGate` → `ThemeProvider` → `Web3Provider` (Wagmi + QueryClient + ConnectKit) → `ChainProvider` (auto-switch to default chain) → `ComplianceProvider` (disconnects a wallet under sanctions) → `BrowserRouter`

## Networking

| Layer          | Tool                                           | Pattern                                                                        |
| -------------- | ---------------------------------------------- | ------------------------------------------------------------------------------ |
| On-chain reads | `useReadContract` / `useReadContracts` (Wagmi) | an interval from `src/constants/polling.ts`, or one of its own beside the read |
| REST           | `useQuery` (React Query)                       | ETH price from AWS API Gateway                                                 |
| Indexer        | `useQuery` (`hooks/Indexer/`)                  | 30s; off without `VITE_INDEXER_URL`                                            |

All fetching is abstracted into hooks that give a page `data` and an `isError` that holds until a read answers (`src/hooks/steadyRead.ts`), since React Query's own drops on each retry: `docs/reference/shell.md`, "When a read fails".

## Routing

- Every page but the terms pages renders in one frame, `src/design/AppShell.tsx`, and is loaded with `lazy()` + `Suspense`. The routes, the sections and what each network shows: `docs/reference/shell.md`.
- Add a section in `APP_SECTIONS` (`src/design/sections.ts`), with its path in `src/constants/routes.ts`, and nowhere else.
- A page in the shell draws only its own `<main>`, in the `src/design/design.css` tokens.

## Testing

- Browser end-to-end tests only, in `browser-e2e/`: `pnpm e2e:chain` (needs a dfi-vaults checkout, `USD_PRIME_CONTRACTS_DIR`), then `pnpm test:browser`. Install the browser once with `pnpm exec playwright install chromium`. Run `pnpm e2e:chain` first; its private anvil loads the saved DiversiFi world (`DIVERSIFI_WORLD_DIR`), which the `dfiusd` project's specs read. The `indexer` and `terms` projects' specs also need a dfi-indexer checkout (`DFI_INDEXER_DIR`), the `indexer` ones a dfi-bot-status checkout (`DFI_BOT_STATUS_DIR`) and the `terms` ones Nix. See `docs/reference/vaults.md`, "Browser end-to-end tests".
- The Cloudflare Worker in front of the app (`worker/`), which says where a visitor may not transact from: `pnpm test:worker`, which needs no chain. See `docs/reference/country-check.md`.
- Serving a devnet build to a phone (its chain with DFiUSD and USD Prime, `scripts/devnet-chain.sh`; devnet wallet; Tailscale address): `docs/reference/devnet.md`.
- `pnpm lint` and `pnpm exec tsc -b` must pass.

## Deploys

- Pushing `main` deploys app.diversifi.tech and testnet.diversifi.tech, once Cloudflare's build settings run our own script; other branches deploy nowhere. Read `docs/reference/serving.md`, "Where the deploy runs", before pushing `main`.

## Key Conventions

- **Multi-chain maps**: all addresses/tokens typed as `Record<chainId, ...>` - supports 1, 11155111, 31337
- **Financial math**: BigNumber.js everywhere; build amounts with `MustBigNumber()` in `lib/numbers.ts`
- **Class merging**: `cn()` = clsx + tailwind-merge; custom Tailwind utilities: `row`, `column`, `stack`, `flexCenter`
- **Theming**: HSL CSS vars in `src/index.css`, dark only (`:root` and `.dark` hold the same values); Redux `theme` slice, applied by `ThemeProvider`
- **Breakpoints**: the shell's drawer below 1024px (`NARROW_SCREEN_QUERY` in `AppShell.tsx`, matched in `AppShell.module.css`)
- **Env vars**: access via `envVar` instance from `constants/environment.ts` (not `import.meta.env` directly); a build-time gate whose code must drop out of other bundles is a top-level constant there instead (`DEVNET_WALLET_IN_BUILD`)
- **Interface text**: explanations go behind `src/design/InfoTip.tsx`; USD Prime forms show only the figures a person acts on (expected fee, max fee).
