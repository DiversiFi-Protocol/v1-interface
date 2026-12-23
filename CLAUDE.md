# DiversiFi v1-interface

## Documentation

- `docs/app.md` is the global reference document; read it first, then only the `docs/reference/` files its "Detail:" lines name (index: `docs/reference/README.md`). Design decisions are in `docs/decisions/`.
- Docs follow the `documentation` skill (`~/.agents/skills/documentation/SKILL.md`).

## Stack

React 19 + TypeScript 5.7 + Vite 6 | Wagmi 2 + Viem + ConnectKit | TanStack Query 5 + Redux Toolkit | TailwindCSS 3 + Radix UI | React Router v7 | pnpm

## Source Tree

```
src/
├── App.tsx              # Routes: every section's routes from design/sections.ts, inside the AppShell layout route
├── main.tsx             # Provider nesting order (see Providers below)
├── pages/
│   ├── Account/         # Account page, opened from the menu's account block: total value, points, vault positions (docs/reference/shell.md)
│   ├── Terms/           # Standalone legal pages: the /terms index, General Terms, USD Prime terms and schedule, Privacy Notice, the two DFiUSD documents (docs/reference/shell.md)
│   ├── Vaults/          # Vaults section: list, vault page, one actions component per vault kind (docs/reference/vaults.md)
│   └── Blocked.tsx      # Geo-compliance block
├── components/
│   └── ui/              # Radix UI wrappers: Button, Tooltip, Popover, etc. (nothing imports them at present)
├── design/              # The v1 design: AppScreen (swap/mint/redeem), DfiusdV1Notice (v1 wind-down notice above it), reserves/ (reserve figures under it), AllocationRing + allocation.ts (the one investments pie)
├── layouts/             # SingleColumnLayout (nothing imports it at present)
├── hooks/
│   ├── BackingPool/     # usePoolReserves, useAssets, mintHook, burnHook, swapHook (v1 BackingPool; reads and swaps serve both)
│   ├── ReserveManager/  # v2 reserve manager: useReserveAssets (live basket), mint and redeem through the router (routerHooks)
│   ├── Indexer/         # useSharePrice, useBorrowerHistory, useWalletPoints: only where VITE_INDEXER_URL is set (.env.mainnet names the live indexer)
│   └── Vaults/          # useVaultSnapshot, useProjectedRate and useLensInvestments (USD Prime's lens, VaultPage only), useVaultQuote, useVaultFlow, useUsdPrimeFeeQuote, useUsdPrimeOutlook (late loans, scheduled changes, past losses), useWalletNetwork
├── lib/
│   ├── numbers.ts       # MustBigNumber(), BigNumber helpers
│   ├── queryClient.ts   # React Query client (10s staleTime/refetchInterval)
│   ├── uniswapUtils.ts  # Uniswap V4 quote/swap helpers
│   ├── indexer/         # dfi-indexer's REST client and the past-rate window
│   └── vaults/          # Vault adapters and reads, transaction steps per kind, amount parsing and formatting
├── constants/
│   ├── tokens.ts        # SUPPORTED_RESERVE_ASSETS (empty on the devnet, read live), BACKED_TOKEN, token addresses
│   ├── contracts.ts     # Contract addresses keyed by chainId; RESERVE_MANAGER_IS_V2 (devnet)
│   ├── localDeployment.ts # The devnet's deployment record, VITE_LOCAL_DEPLOYMENT
│   ├── chain.ts         # Chain config: mainnet(1), sepolia(11155111), hardhat(31337)
│   ├── routes.ts        # PageRoutes + TermsRoutes enums
│   ├── vaults.ts        # Per-chain vault list; an empty list hides the Vaults section
│   └── environment.ts   # EnvVar class — validates VITE_ env vars, exposes chainId
├── state/               # Redux: theme + formSettings slices, persisted to localStorage
├── providers/           # Context providers (see Providers below)
├── design/              # DiversiFi app design: AppShell (the one frame: side menu with the logo in its top left corner and AccountBlock under it, top bar, footer), sections.ts (the section config), AppScreen (swap/mint/redeem), PoolNotOnChain
├── devnet/              # Devnet wallet + account picker, devnet builds only (docs/reference/devnet.md)
├── abi/                 # Contract ABIs: IBackingPool, reserveManager, mintBurnRouter, indexToken, UniswapV4Router/Quoter, Permit2, usdPrime* (generated, the lens included)
├── icons/               # SVG icon components
├── index.css            # Tailwind + HSL CSS vars
└── styles/              # reset.css, fonts.css
```

## Providers (nesting order in main.tsx)

`Redux` → `PersistGate` → `ThemeProvider` → `Web3Provider` (Wagmi + QueryClient + ConnectKit) → `ChainProvider` (auto-switch to default chain) → `ComplianceProvider` (geo-block) → `BrowserRouter`

## Networking

| Layer          | Tool                                           | Pattern                             |
| -------------- | ---------------------------------------------- | ----------------------------------- |
| On-chain reads | `useReadContract` / `useReadContracts` (Wagmi) | 10s staleTime + 10s refetchInterval |
| REST           | `useQuery` (React Query)                       | ETH price from AWS API Gateway      |
| Indexer        | `useQuery` (`hooks/Indexer/`)                  | 30s; off without `VITE_INDEXER_URL` |

All fetching is abstracted into hooks returning `{ data, isLoading, isError, isFetching }`.

## Routing

- React Router v7 with `lazy()` + `Suspense` (per-page code splitting)
- Each page renders inside `PageErrorBoundary` (keyed by address), so a page that throws shows its error in the shell rather than a black screen; on the dev server the error is also written to the server log as `[page error]` (docs/reference/shell.md)
- Layout: one frame, `src/design/AppShell.tsx`: a side menu at 1024px and wider, a drawer behind a menu button below (docs/reference/shell.md)
- Route enums in `src/constants/routes.ts`
- Sections are one list, `APP_SECTIONS` in `src/design/sections.ts`: each names its menu heading (`SECTION_GROUPS`: diversified tokens, diversified savings, vaults), routes, pages and whether the network has it; a section the network does not have has no menu entry and no route. Add a section there and nowhere else.
- Main routes: `/` and `/dfiusd` DFiUSD (where the network has a reserve manager, `RESERVE_MANAGER_AVAILABLE`: the v1 BackingPool on mainnet and Sepolia, the v2 reserve manager from `VITE_LOCAL_DEPLOYMENT` on the devnet; elsewhere `/` is a "not on this network" notice, docs/reference/dfiusd.md) · `/vaults/:vaultAddress` (only when the chain's vault list is not empty; no page lists every vault: the menu's USD Prime entry and `/vaults` open the USD Prime vault's page) · `/account` (no section: the account block at the top of the side menu opens it on every network) · `/blocked`, `/terms` (the index listing the five documents) and `/terms/*` (outside the shell)
- A page in the shell draws only its own `<main>`, in the `src/design/design.css` tokens.

## Testing

- Browser end-to-end tests only, in `browser-e2e/`: `pnpm e2e:chain` (needs a dfi-vaults checkout, `USD_PRIME_CONTRACTS_DIR`), then `pnpm test:browser`. Install the browser once with `pnpm exec playwright install chromium`. Run `pnpm e2e:chain` first; its private anvil loads the saved DiversiFi world (`DIVERSIFI_WORLD_DIR`), which the `dfiusd` project's specs read. The `indexer` project's specs also need dfi-indexer and dfi-bot-status checkouts (`DFI_INDEXER_DIR`, `DFI_BOT_STATUS_DIR`). See `docs/reference/vaults.md`, "Browser end-to-end tests".
- Serving a devnet build to a phone (its chain with DFiUSD and USD Prime, `scripts/devnet-chain.sh`; devnet wallet; Tailscale address): `docs/reference/devnet.md`.
- `pnpm lint` and `pnpm exec tsc -b` must pass.

## Self-Improvement Rules

- When the user overrides a suggested edit, appends corrections, or rejects an approach — update this file immediately with the design decision and reasoning. Apply that decision in all future edits without being asked again.
- After any feature change, update the relevant section(s) of this file to reflect the current state. This file should always describe how the app actually works, not how it used to work.

## Key Conventions

- **Multi-chain maps**: all addresses/tokens typed as `Record<chainId, ...>` — supports 1, 11155111, 31337
- **Financial math**: BigNumber.js everywhere; build amounts with `MustBigNumber()` in `lib/numbers.ts`
- **Class merging**: `cn()` = clsx + tailwind-merge; custom Tailwind utilities: `row`, `column`, `stack`, `flexCenter`
- **Theming**: HSL CSS vars in `src/index.css`, dark only (`:root` and `.dark` hold the same values); Redux `theme` slice, applied by `ThemeProvider`
- **Breakpoints**: the shell's drawer below 1024px (`NARROW_SCREEN_QUERY` in `AppShell.tsx`, matched in `AppShell.module.css`)
- **Env vars**: access via `envVar` instance from `constants/environment.ts` (not `import.meta.env` directly); a build-time gate whose code must drop out of other bundles is a top-level constant there instead (`DEVNET_WALLET_IN_BUILD`)
- **Minimal interface text**: no long explanatory sentences on forms; put an explanation behind a small info icon shown on hover (`src/design/InfoTip.tsx`, shared by every form). Asked for on the USD Prime forms: show only the figures a person acts on, such as the expected fee and the max fee.
