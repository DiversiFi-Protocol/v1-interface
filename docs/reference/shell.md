# The app shell and its sections

> **This file owns:** the one frame every page renders in (`AppShell`), its side menu, drawer, top bar and footer, the section config (`APP_SECTIONS`) and which section each network shows, the routes the shell builds from it, the Account section, and the shell's browser tests.
>
> **This file does NOT own:** what the Vaults pages show (`vaults.md`), the devnet wallet itself and the notice on a network without the DFiUSD pool (`devnet.md`), the swap, mint and redeem screen's own behavior (`src/design/AppScreen.tsx`), or the reasoning, which the decision record holds.
>
> **If you find a claim in this file's scope stated somewhere else, the other copy is the one to change.**

Tier-1 anchor: `docs/app.md`, "The app shell and its sections".

Decided in: `docs/decisions/2026-12-09-one-app-shell-with-a-section-config.md`.

## The section config

- `src/design/sections.ts` holds `APP_SECTIONS`, in menu order.
  Each `AppSection` has an `id` (also the menu entry's test id, `section-link-<id>`), a lowercase `title`, a one-line `caption`, the `path` the menu links to, the `routes` it owns, each with its lazily loaded page, and `availableOnThisNetwork`.
- `SHOWN_SECTIONS` is the list with every section this network does not have left out; the menu and the routes are both built from it, so a hidden section has neither a menu entry nor a route.
- `LANDING_IN_A_SECTION` says whether a shown section owns `/`; where none does, `/` is `PoolNotOnChain`.

| Section    | Menu path   | Routes                             | Shown when                                                     |
| ---------- | ----------- | ---------------------------------- | -------------------------------------------------------------- |
| `reserves` | `/reserves` | `/`, `/reserves` (`AppScreen`)     | `DFIUSD_POOL_ON_CHAIN` (mainnet and Sepolia)                   |
| `vaults`   | `/vaults`   | `/vaults`, `/vaults/:vaultAddress` | `VAULTS_SECTION_SHOWN` (the network's vault list is not empty) |
| `account`  | `/account`  | `/account`                         | always                                                         |

- Shown today: mainnet and Sepolia, Reserves and Account; the local chain with a vault list, Vaults and Account; the local chain without one, Account alone.
- **Adding a section** (v2-interface's Savings at `/savings`, Claims at `/claims`, a portfolio): add its route to `PageRoutes` in `src/constants/routes.ts` and one entry to `APP_SECTIONS` with its page and its gate.
  Nothing else lists sections.

## Routes

- `src/App.tsx` renders every route of `SHOWN_SECTIONS`, the `/` notice where `LANDING_IN_A_SECTION` is false, and the not-found page (`*`, `src/pages/NotFound.tsx`, test id `not-found`) as children of `AppShell`.
- `/blocked` and the terms pages (`TermsRoutes`) render on their own, outside the shell.
- Every page in the shell draws only its own `<main>`; the shell loads it inside a `Suspense` that shows "loading" in the page area, so the menu and the top bar stay while a page loads.

## The shell

`src/design/AppShell.tsx` and `AppShell.module.css`, in the `src/design/design.css` tokens; its root carries `dfi-app`.

- **Side menu** (`#app-menu`, test id `app-menu`): the wordmark, linking to diversifi.tech; the sections nav (`<nav aria-label="sections">`), each entry a numbered title with its caption as the link's description, `aria-current="page"` on the section whose route is open; at the foot, the network (on a phone) and, in a devnet build, the devnet wallet's account menu (`DevnetWalletPicker`).
- **Top bar** (`<header>`, the page's banner): on a narrow screen, the menu button (`aria-label="menu"`, `aria-expanded`, `aria-controls="app-menu"`) and the mark; always, the network pill (`DEVNET` on 31337, otherwise `ETHEREUM`, `WRONG NETWORK` in the warning colour when the wallet is on another chain) and the wallet button ("connect wallet", which opens ConnectKit, or the short address, labelled `connected as <address>. disconnect`, which disconnects).
- **Footer**: the risk note (`FOOTNOTE`), the terms links (General Terms, DFiUSD Terms, Mint User Agreement), the learn links (docs, whitepaper, audit), the social links (X, Discord), each opening in a new tab, and "proof, not promises."
- **Widths**: at 1024px and wider the menu is a sticky 256px column beside the page.
  Below 1024px (`NARROW_SCREEN_QUERY`) it is a drawer from the left, hidden and `inert` until the menu button opens it; it closes on a route change, on Escape (focus returns to the menu button), on the close button and on a tap on the backdrop, and locks the page's scroll while open.
  Below 480px the network pill leaves the top bar and the network shows in the menu instead.
- **Disconnect**: the wallet button tells the open page through `useOnWalletButtonDisconnect` (`src/design/walletButtonDisconnect.ts`); the swap screen uses it to start over, as it did with the old top nav's `onDisconnect`.

## The Account section

`src/pages/Account/Account.tsx` (test id `account-page`), in `account.module.css`:

- Wallet: the connected address (`account-address`) with a link to the network's block explorer where it has one, or "connect wallet".
- DFiUSD and the reserve coins, where DFiUSD is on the network and a wallet is connected: the wallet's DFiUSD and each reserve coin, in brand order, read by `useAssetBalances` and rounded down to the cent (`account-balances`).
- Vaults, where the section is shown: one `VaultPositionRow` per listed vault (`account-vault`), with the same position figure and waiting lines as the vault card (`describeWalletPosition` in `src/pages/Vaults/vaultFigures.ts`) and a link to the vault's page.
- Settings: the language, English, the only one.

## Browser end-to-end tests

- `browser-e2e/appShell.spec.ts` (the `app` project, the local chain with USD Prime listed): the menu lists Vaults and Account and `/reserves` is not a page; every page (`/`, `/vaults`, a vault's page, `/account`, an unknown address) opens in the shell on a desktop and on a phone viewport, with the right entry current, the drawer opening and closing with Escape on the phone, and the top bar's "connect wallet" in view and opening the wallet list; on a phone the menu moves between sections and folds away after each choice and on its close button; a connected wallet stays connected across sections, Account shows its address and its position in USD Prime, and the wallet button disconnects from a vault's page.
- `browser-e2e/vaultsHidden.emptyList.spec.ts`: with an empty vault list the menu lists Account alone, on a desktop and in the phone's drawer.
- `browser-e2e/appShell.mainnetBuild.spec.ts`: the mainnet production build lists Reserves and Account, opens on Reserves at `/` and at `/reserves`, and has no `/vaults`.
- `browser-e2e/servedPages.mainnetBuild.spec.ts`: every page the mainnet production build serves (`/`, `/reserves`, `/account`, the three terms pages, `/blocked` and an unknown address) shows its heading and throws no uncaught error.
- How the tests are run: `vaults.md`, "Browser end-to-end tests".
