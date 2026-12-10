# DiversiFi v1-interface

## Documentation

- `docs/app.md` is the global reference document; read it first, then only the `docs/reference/` files its "Detail:" lines name (index: `docs/reference/README.md`). Design decisions are in `docs/decisions/`.
- Docs follow the `documentation` skill (`~/.agents/skills/documentation/SKILL.md`).

## Stack

React 19 + TypeScript 5.7 + Vite 6 | Wagmi 2 + Viem + ConnectKit | TanStack Query 5 + Redux Toolkit + URQL | TailwindCSS 3 + Radix UI | React Router v7 | pnpm

## Source Tree

```
src/
├── App.tsx              # Routes: every section's routes from design/sections.ts, inside the AppShell layout route
├── main.tsx             # Provider nesting order (see Providers below)
├── pages/
│   ├── Pool/            # Old swap/mint/burn UI, no longer routed (AppScreen replaced it)
│   ├── Account/         # Account section: the wallet, its balances and vault positions, settings (docs/reference/shell.md)
│   ├── Terms/           # Legal pages
│   ├── Vaults/          # Vaults section: list, vault page, USD Prime depositor actions (docs/reference/vaults.md)
│   └── Blocked.tsx      # Geo-compliance block
├── components/
│   └── ui/              # Radix UI wrappers: Button, Dialog, Tabs, Tooltip, Popover, etc. (used by the old Pool page)
├── layouts/             # SingleColumnLayout, used only by the old Pool page
├── hooks/
│   ├── BackingPool/     # usePoolReserves, useAssets, mintHook, burnHook, swapHook
│   ├── Vaults/          # useVaultSnapshot, useUsdPrimeFeeQuote, useVaultTransaction
│   └── UniswapGraphHooks/
├── lib/
│   ├── numbers.ts       # formatNumber(), BigNumber helpers
│   ├── queryClient.ts   # React Query client (10s staleTime/refetchInterval)
│   ├── uniswapUtils.ts  # Uniswap V4 quote/swap helpers
│   └── vaults/          # Vault reads, USD Prime state and steps, amount parsing and formatting
├── constants/
│   ├── tokens.ts        # SUPPORTED_RESERVE_ASSETS, BACKED_TOKEN, token addresses
│   ├── contracts.ts     # Contract addresses keyed by chainId
│   ├── chain.ts         # Chain config: mainnet(1), sepolia(11155111), hardhat(31337)
│   ├── routes.ts        # PageRoutes + TermsRoutes enums
│   ├── vaults.ts        # Per-chain vault list; an empty list hides the Vaults section
│   └── environment.ts   # EnvVar class — validates VITE_ env vars, exposes chainId
├── state/               # Redux: theme + formSettings slices, persisted to localStorage
├── providers/           # Context providers (see Providers below)
├── design/              # DiversiFi app design: AppShell (the one frame: side menu, top bar, footer), sections.ts (the section config), AppScreen (swap/mint/redeem), PoolNotOnChain
├── devnet/              # Devnet wallet + account picker, devnet builds only (docs/reference/devnet.md)
├── abi/                 # Contract ABIs: IBackingPool, UniswapV4Router/Quoter, Permit2, usdPrime* (generated)
├── icons/               # SVG icon components
└── styles/              # index.css (Tailwind + HSL CSS vars), reset.css, fonts.css
```

## Providers (nesting order in main.tsx)

`Redux` → `PersistGate` → `ThemeProvider` → `Web3Provider` (Wagmi + QueryClient + ConnectKit) → `ChainProvider` (auto-switch to default chain) → `ComplianceProvider` (geo-block) → `BrowserRouter`

## Networking

| Layer          | Tool                                           | Pattern                             |
| -------------- | ---------------------------------------------- | ----------------------------------- |
| On-chain reads | `useReadContract` / `useReadContracts` (Wagmi) | 10s staleTime + 10s refetchInterval |
| REST           | `useQuery` (React Query)                       | ETH price from AWS API Gateway      |
| GraphQL        | URQL client                                    | Uniswap subgraph                    |

All fetching is abstracted into hooks returning `{ data, isLoading, isError, isFetching }`.

## Routing

- React Router v7 with `lazy()` + `Suspense` (per-page code splitting)
- Layout: one frame, `src/design/AppShell.tsx`: a side menu at 1024px and wider, a drawer behind a menu button below (docs/reference/shell.md)
- Route enums in `src/constants/routes.ts`
- Sections are one list, `APP_SECTIONS` in `src/design/sections.ts`: each names its routes, pages and whether the network has it; a section the network does not have has no menu entry and no route. Add a section there and nowhere else.
- Main routes: `/` and `/reserves` Reserves (where the DFiUSD pool is deployed, `DFIUSD_POOL_ON_CHAIN`; elsewhere `/` is a "not on this network" notice) · `/vaults` and `/vaults/:vaultAddress` (only when the chain's vault list is not empty) · `/account` · `/blocked` and `/terms/*` (outside the shell)
- A page in the shell draws only its own `<main>`, in the `src/design/design.css` tokens.

## Testing

- Browser end-to-end tests only: `pnpm e2e:chain` (needs a dfi-vaults checkout, `USD_PRIME_CONTRACTS_DIR`), then `pnpm test:browser`. See `docs/reference/vaults.md`, "Browser end-to-end tests".
- Serving a devnet build to a phone (devnet wallet, Tailscale address): `docs/reference/devnet.md`.
- `pnpm lint` and `pnpm exec tsc -b` must pass.

## Self-Improvement Rules

- When the user overrides a suggested edit, appends corrections, or rejects an approach — update this file immediately with the design decision and reasoning. Apply that decision in all future edits without being asked again.
- After any feature change, update the relevant section(s) of this file to reflect the current state. This file should always describe how the app actually works, not how it used to work.

## Key Conventions

- **Multi-chain maps**: all addresses/tokens typed as `Record<chainId, ...>` — supports 1, 11155111, 31337
- **Financial math**: BigNumber.js everywhere; display via `formatNumber()` in `lib/numbers.ts`
- **Class merging**: `cn()` = clsx + tailwind-merge; custom Tailwind utilities: `row`, `column`, `stack`, `flexCenter`
- **Theming**: HSL CSS vars in `styles/index.css` (`:root` / `.dark`); Redux `theme` slice + `next-themes`
- **Breakpoints**: the shell's drawer below 1024px (`NARROW_SCREEN_QUERY` in `AppShell.tsx`, matched in `AppShell.module.css`)
- **Env vars**: access via `envVar` instance from `constants/environment.ts` (not `import.meta.env` directly); a build-time gate whose code must drop out of other bundles is a top-level constant there instead (`DEVNET_WALLET_IN_BUILD`)
