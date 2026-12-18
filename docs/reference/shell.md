# The app shell and its sections

> **This file owns:** the one frame every page renders in (`AppShell`), its side menu, drawer, top bar and footer, the section config (`APP_SECTIONS`) and which section each network shows, the routes the shell builds from it, the info icon every form shares (`InfoTip`), the Account section, and the shell's browser tests.
>
> **This file does NOT own:** what the Vaults pages show (`vaults.md`), the devnet wallet itself and the notice on a network without a reserve manager (`devnet.md`), the swap, mint and redeem screen's own behavior (`dfiusd.md`), or the reasoning, which the decision records hold.
>
> **If you find a claim in this file's scope stated somewhere else, the other copy is the one to change.**

Tier-1 anchor: `docs/app.md`, "The app shell and its sections".

Decided in: `docs/decisions/2026-12-09-one-app-shell-with-a-section-config.md`, `docs/decisions/2026-12-10-dfiusd-section-on-the-devnet-through-the-v2-reserve-manager.md`.

## The section config

- `src/design/sections.ts` holds `APP_SECTIONS`, in menu order.
  Each `AppSection` has an `id` (also the menu entry's test id, `section-link-<id>`), a `title` (lowercase, except a token's or vault's own name such as DFiUSD or USD Prime), a one-line `caption`, the menu heading it sits under (`group`), the `path` the menu links to, the `routes` it owns, each with its lazily loaded page, and `availableOnThisNetwork`.
- `SECTION_GROUPS` is the menu's headings, in order: diversified tokens, diversified savings, vaults, my portfolio overview.
- `SHOWN_SECTIONS` is the list with every section this network does not have left out; the menu and the routes are both built from it, so a hidden section has neither a menu entry nor a route.
- `SHOWN_SECTION_GROUPS` is the menu as drawn: each heading with its shown sections, leaving out a heading with none.
- `LANDING_IN_A_SECTION` says whether a shown section owns `/`; where none does, `/` is `PoolNotOnChain`.

| Section   | Heading               | Menu path                  | Routes                       | Shown when                                                                    |
| --------- | --------------------- | -------------------------- | ---------------------------- | ----------------------------------------------------------------------------- |
| `dfiusd`  | diversified tokens    | `/dfiusd`                  | `/`, `/dfiusd` (`AppScreen`) | `RESERVE_MANAGER_AVAILABLE` (mainnet, Sepolia, the local chain with a record) |
| `vaults`  | vaults                | the USD Prime vault's page | `/vaults/:vaultAddress`      | `VAULTS_SECTION_SHOWN` (the network's vault list is not empty)                |
| `account` | my portfolio overview | `/account`                 | `/account`                   | always                                                                        |

- Shown today: mainnet and Sepolia, DFiUSD and Account; the devnet (the local chain with its deployment record and vault list), DFiUSD, USD Prime (the `vaults` section) and Account; the local chain without either, Account alone.
- **Adding a section** (v2-interface's Savings at `/savings`, Claims at `/claims`, a portfolio): add its route to `PageRoutes` in `src/constants/routes.ts` and one entry to `APP_SECTIONS` with its page, its heading and its gate.
  Nothing else lists sections.

## Routes

- `src/App.tsx` renders every route of `SHOWN_SECTIONS`, the `/` notice where `LANDING_IN_A_SECTION` is false, and the not-found page (`*`, `src/pages/NotFound.tsx`, test id `not-found`) as children of `AppShell`.
- `/blocked` and the terms pages (`TermsRoutes`) render on their own, outside the shell.
- Every page in the shell draws only its own `<main>`; the shell loads it inside a `Suspense` that shows "loading" in the page area, so the menu and the top bar stay while a page loads.
- Inside that, each page sits in an error boundary (`src/design/PageErrorBoundary.tsx`), keyed by address: a page that throws while it renders shows "This page hit an error" with the error's message and a reload link, and the menu and top bar stay, instead of React removing the whole app and leaving an empty dark screen.
  On the dev server the error, the page's address and the browser also go to the server's log as `[page error]` (`src/design/reportPageError.ts`, `devServerPageErrors` in `vite.config.ts`), so an error seen on a phone can be read where the app is served; a built app sends nothing.

## The shell

`src/design/AppShell.tsx` and `AppShell.module.css`, in the `src/design/design.css` tokens; its root carries `dfi-app`.

- **Side menu** (`#app-menu`, test id `app-menu`): the wordmark, linking to diversifi.tech; the sections nav (`<nav aria-label="sections">`), each heading of `SHOWN_SECTION_GROUPS` in small capitals over its sections' list, each entry a title with its caption as the link's description, `aria-current="page"` on the section whose route is open; at the foot, the network (on a phone) and, in a devnet build, the devnet wallet's account menu (`DevnetWalletPicker`).
- **Top bar** (`<header>`, the page's banner): on a narrow screen, the menu button (`aria-label="menu"`, `aria-expanded`, `aria-controls="app-menu"`) and the mark; always, the network pill (`DEVNET` on 31337, otherwise `ETHEREUM`, `WRONG NETWORK` in the warning colour when the wallet is on another chain) and the wallet button ("connect wallet", which opens ConnectKit, or the short address, labelled `connected as <address>. disconnect`, which disconnects).
- **Footer**: the risk note (`FOOTNOTE`), the terms links (General Terms, DFiUSD Terms, Mint User Agreement), the learn links (docs, whitepaper, audit), the social links (X, Discord), each opening in a new tab.
- **Widths**: at 1024px and wider the menu is a sticky 256px column beside the page.
  Below 1024px (`NARROW_SCREEN_QUERY`) it is a drawer from the left, hidden and `inert` until the menu button opens it; it closes on a route change, on Escape (focus returns to the menu button), on the close button and on a tap on the backdrop, and locks the page's scroll while open.
  Below 480px the network pill leaves the top bar and the network shows in the menu instead.
- **Info icon** (`src/design/InfoTip.tsx`, `InfoTip.module.css`): every form's explanations sit behind this small "i" instead of in sentences on the form.
  Its text shows on hover, on keyboard focus and on a tap (a tap focuses the button), and is the button's description, so a screen reader reads it with the button.
  The text is placed against the nearest positioned ancestor, so a form gives its title row `position: relative` and the text spans the form's width; each use names a test id, and the text carries it with `-text`.
  Where that ancestor is a bordered box rather than a title row inside one, the caller moves the text onto the box's own edges with `textClassName`, as the DFiUSD v1 notice does.
  An `interactive` tip holds controls, such as the USD Prime max fee's Modify button and field: its text is a group named by the label instead of the button's description, and a press on the icon pins it open (`aria-expanded`) until a press outside it or Escape.
- **Disconnect**: the wallet button tells the open page through `useOnWalletButtonDisconnect` (`src/design/walletButtonDisconnect.ts`); the swap screen uses it to start over, as it did with the old top nav's `onDisconnect`.

## The Account section

`src/pages/Account/Account.tsx` (test id `account-page`), in `account.module.css`:

- Wallet: the connected address (`account-address`) with a link to the network's block explorer where it has one, or "connect wallet".
- DFiUSD and the reserve coins, where the network has a reserve manager and a wallet is connected: the wallet's DFiUSD and each basket coin (`useBasketCoins`: brand order on v1, the reserve manager's own order on v2), read by `useAssetBalances` and rounded down to the cent (`account-balances`).
- Vaults, where the section is shown: one `VaultPositionRow` per listed vault (`account-vault`), with the same position figure and waiting lines as the vault card (`describeWalletPosition` in `src/pages/Vaults/vaultFigures.ts`) and a link to the vault's page.
- Settings: the language, English, the only one.

## Browser end-to-end tests

- `browser-e2e/appShell.spec.ts` (the `app` project, the local chain with USD Prime listed): built without a deployment record, the menu lists USD Prime (opening the USD Prime vault's page) and Account and `/dfiusd` is not a page; every page (`/`, a vault's page, `/vaults`, which opens the USD Prime vault's page and leaves no history entry, `/account` and an unknown address, not found) opens in the shell on a desktop and on a phone viewport, with the right entry current, the drawer opening and closing with Escape on the phone, and the top bar's "connect wallet" in view and opening the wallet list; on a phone the menu moves between sections and folds away after each choice and on its close button; a connected wallet stays connected across sections, Account shows its address and its position in USD Prime, and the wallet button disconnects from a vault's page.
- `browser-e2e/vaultsHidden.emptyList.spec.ts`: with an empty vault list the menu lists Account alone, on a desktop and in the phone's drawer.
- `browser-e2e/appShell.mainnetBuild.spec.ts`: the mainnet production build lists DFiUSD and Account, opens on DFiUSD at `/` and at `/dfiusd`, and has no `/vaults`.
- `browser-e2e/servedPages.mainnetBuild.spec.ts`: every page the mainnet production build serves (`/`, `/dfiusd`, `/account`, the three terms pages, `/blocked` and an unknown address) shows its heading and throws no uncaught error, and the linked tab icon has the colors of the header's ring mark.
- How the tests are run: `vaults.md`, "Browser end-to-end tests".
