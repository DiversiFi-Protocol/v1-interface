# The app shell and its sections

> **This file owns:** the one frame every page renders in (`AppShell`), its side menu, drawer, top bar and footer, the section config (`APP_SECTIONS`) and which section each network shows, the routes the shell builds from it, the info icon every form shares (`InfoTip`), how long any page says that something did not load (`steadyRead`), the account block, the account's total value and the Account page (what they count, the coins they price and the points they read from the indexer), and the shell's browser tests.
>
> **This file does NOT own:** what the Vaults pages show (`vaults.md`), the devnet wallet itself and the notice on a network without a reserve manager (`devnet.md`), the swap, mint and redeem screen's own behavior (`dfiusd.md`), or the reasoning, which the decision records hold.
>
> **If you find a claim in this file's scope stated somewhere else, the other copy is the one to change.**

Tier-1 anchor: `docs/app.md`, "The app shell and its sections".

Decided in: `docs/decisions/2026-12-09-one-app-shell-with-a-section-config.md`, `docs/decisions/2026-12-10-dfiusd-section-on-the-devnet-through-the-v2-reserve-manager.md`, `docs/decisions/2026-12-19-account-block-at-the-top-of-the-menu.md`, `docs/decisions/2026-12-20-footer-without-the-risk-note.md`, `docs/decisions/2026-12-20-account-holdings-greatest-first-without-zeros.md`, `docs/decisions/2026-12-20-logo-at-the-top-left-of-the-menu.md`, `docs/decisions/2026-12-20-my-account-capitalized-without-settings.md`, `docs/decisions/2026-12-23-new-terms-published-without-savings-and-dfiusd.md`, `docs/decisions/2026-12-26-account-total-counts-coins-chainlink-prices.md`, `docs/decisions/2026-12-09-vaults-section-hidden-while-the-list-is-empty.md`, `docs/decisions/2026-12-09-app-screen-says-when-dfiusd-is-not-on-the-network.md`, `docs/decisions/2026-12-12-usd-prime-page-says-shares-with-logos-and-shows-no-description.md`.

## The section config

- `src/design/sections.ts` holds `APP_SECTIONS`, in menu order.
  Each `AppSection` has an `id` (also the menu entry's test id, `section-link-<id>`), a `title` (lowercase, except a token's or vault's own name such as DFiUSD or USD Prime), a one-line `caption`, the menu heading it sits under (`group`), the `path` the menu links to (DFiUSD's is `PageRoutes.DFiUSD`), the `routes` it owns, each with its lazily loaded page, and `availableOnThisNetwork`.
- `SECTION_GROUPS` is the menu's headings, in order: diversified tokens, diversified savings, vaults.
- `SHOWN_SECTIONS` is the list with every section this network does not have left out; the menu and the routes are both built from it, so a hidden section has neither a menu entry nor a route.
- `SHOWN_SECTION_GROUPS` is the menu as drawn: each heading with its shown sections, leaving out a heading with none.
- `LANDING_IN_A_SECTION` says whether a shown section owns `/`; where none does, `/` is `PoolNotOnChain`.

| Section  | Heading            | Menu path                  | Routes                       | Shown when                                                                    |
| -------- | ------------------ | -------------------------- | ---------------------------- | ----------------------------------------------------------------------------- |
| `dfiusd` | diversified tokens | `/dfiusd`                  | `/`, `/dfiusd` (`AppScreen`) | `RESERVE_MANAGER_AVAILABLE` (mainnet, Sepolia, the local chain with a record) |
| `vaults` | vaults             | the USD Prime vault's page | `/vaults/:vaultAddress`      | `VAULTS_SECTION_SHOWN` (the network's vault list is not empty)                |

- Shown today: mainnet, DFiUSD and USD Prime (the `vaults` section); Sepolia, DFiUSD; the devnet (the local chain with its deployment record and vault list), DFiUSD and USD Prime (the `vaults` section); the local chain without either, no section, and the menu draws no sections nav.
- The Account page is no section: the account block at the top of the menu opens it, on every network ("The account block and the Account page").
- **Adding a section** (v2-interface's Savings at `/savings`, Claims at `/claims`, a portfolio): add its route to `PageRoutes` in `src/constants/routes.ts` and one entry to `APP_SECTIONS` with its page, its heading and its gate.
  Nothing else lists sections.

## Routes

- `src/App.tsx` renders every route of `SHOWN_SECTIONS`, `/account` (`PageRoutes.Account`, the Account page), the `/` notice where `LANDING_IN_A_SECTION` is false, and the not-found page (`*`, `src/pages/NotFound.tsx`, test id `not-found`) as children of `AppShell`.
- The banner of a visitor who may not transact from where they are is drawn above every route, the shell's and the others (`country-check.md`, "What the app does with it").
- `/blocked`, the address of a page the app no longer has, opens `/`.
- The terms pages (`TermsRoutes`) render on their own, outside the shell.
  `/terms` (`TermsIndexPage`) lists the five documents with the footer's labels, because the USD Prime schedule names app.diversifi.tech/terms as the place they are published.
  The terms are `GeneralTermsPage` (which links the product terms), `USDPrimeTermsPage` (its schedule names the provider, notice address, eligible users and the contract addresses, administrator and fees verified on 2026-12-22), `PrivacyNoticePage`, `DFiUSDTermsPage` and `DFiUSDMintUserTermsPage`.
  The USD Prime schedule admits any accredited investor from outside of the Prohibited Jurisdictions, subject to the General Terms, with no separate professional or institutional status required.
  Before granting or continuing direct deposit access or approving a screened deposit, DiversiFi relies on the depositing wallet's signed statement for the current terms, retaining a dated record of the message, wallet address and exact versions accepted.
  Proof may be required in an individual case; the Privacy Notice distinguishes that information from the signed record (`docs/decisions/2026-12-26-accounts-sign-the-terms-before-they-transact.md`).
  The words of every one but the privacy notice are what an account signs, so a change to them needs a new version (`terms-acceptance.md`, "The versions of the terms").
  Each carries its "Last updated" date; the DFiUSD Terms keep the September 2025 text and date, except that their second heading now names the coin in full, and no Diversified Savings terms are served (`docs/decisions/2026-12-23-new-terms-published-without-savings-and-dfiusd.md`).
  The Mint User Agreement is the September 2025 text with Iraq among its prohibited places, and says December 2026 (`docs/decisions/2026-12-27-unauthorized-jurisdictions-view-under-a-banner.md`).
  `/terms` and all five documents share one set of styles, `legalStyles` (`src/pages/Terms/legalStyles.ts`): headings are left-aligned, so a heading that wraps on a phone keeps ordinary spaces between its words, and paragraphs and lists are justified, except the USD Prime schedule's list, which `USDPrimeTermsPage` left-aligns.
  A contract address (`<code>`) breaks onto a second line where its line, the screen less the page's margins, is too short for it, so a phone shows every line whole and the page does not slide sideways.
  On a wide window each of these pages sits in the middle: a document as a column at most 54rem wide, and `/terms`, from 1024px, only as wide as its longest line, so that its short lines are in the middle too.
- Every page in the shell draws only its own `<main>`; the shell loads it inside a `Suspense` that shows "loading" in the page area, so the menu and the top bar stay while a page loads.
- Inside that, each page sits in an error boundary (`src/design/PageErrorBoundary.tsx`), keyed by address: a page that throws while it renders shows "This page hit an error" with the error's message and a reload link, and the menu and top bar stay, instead of React removing the whole app and leaving an empty dark screen.
  On the dev server the error, the page's address and the browser also go to the server's log as `[page error]` (`src/design/reportPageError.ts`, `devServerPageErrors` in `vite.config.ts`), so an error seen on a phone can be read where the app is served; a built app sends nothing.

## The shell

`src/design/AppShell.tsx` and `AppShell.module.css`, in the `src/design/design.css` tokens; its root carries `dfi-app`.

- **Side menu** (`#app-menu`, test id `app-menu`): in the window's top left corner, DiversiFi's logo (`Wordmark`, `src/design/coins.tsx`: the mark and the name), linking to diversifi.tech (`aria-label="DiversiFi home"`), and, in the drawer, the close button at the end of its row; under it, the account block (`AccountBlock`, "The account block and the Account page"); the sections nav (`<nav aria-label="sections">`), drawn only where a heading has a section, each heading of `SHOWN_SECTION_GROUPS` in small capitals over its sections' list, each entry a title with its caption as the link's description, `aria-current="page"` on the section whose route is open; at the foot, the network (on a phone) and, in a devnet build, the devnet wallet's account menu (`DevnetWalletPicker`).
- **Top bar** (`<header>`, the page's banner): only below 1024px, where the drawer hides the menu's logo, the menu button (`aria-label="menu"`, `aria-expanded`, `aria-controls="app-menu"`) and the logo's mark alone (`Mark`), with the same link; always, the network pill (`NETWORK_LABEL`, `src/constants/chain.ts`: `ETHEREUM` on mainnet, `SEPOLIA` on Sepolia, `DEVNET` on 31337; `WRONG NETWORK` in the warning colour when the wallet is on another chain) and the wallet button ("connect wallet", which opens ConnectKit, or the short address, labelled `connected as <address>. disconnect`, which disconnects).
- **Footer**: the terms links (General Terms, USD Prime Terms, DFiUSD Terms, Mint User Agreement, Privacy Notice), the learn links (docs, whitepaper, audit), the social links (X, Discord), each opening in a new tab.
- **Widths**: at 1024px and wider the menu is a sticky 256px column beside the page.
  The menu, the drawer and the top bar stay in view below `--banner-height`, which is zero for a visitor without the country check's banner.
  Below 1024px (`NARROW_SCREEN_QUERY`) it is a drawer from the left, hidden and `inert` until the menu button opens it; it closes on a route change, on Escape (focus returns to the menu button), on the close button and on a tap on the backdrop, and locks the page's scroll while open.
  Below 480px the network pill leaves the top bar and the network shows in the menu instead.
- **Info icon** (`src/design/InfoTip.tsx`, `InfoTip.module.css`): every form's explanations sit behind this small "i" instead of in sentences on the form.
  Its text shows on hover, on keyboard focus and on a tap (a tap focuses the button), and is the button's description, so a screen reader reads it with the button.
  The text is placed against the nearest positioned ancestor, so a form gives its title row `position: relative` and the text spans the form's width; each use names a test id, and the text carries it with `-text`.
  Where that ancestor is a bordered box rather than a title row inside one, the caller moves the text onto the box's own edges with `textClassName`, as the DFiUSD v1 notice does.
  An `interactive` tip holds controls, such as the USD Prime max fee's Modify button and field: its text is a group named by the label instead of the button's description, and a press on the icon pins it open (`aria-expanded`) until a press outside it or Escape.
- **Terms window** (`TermsWindow`): the shell draws the one window that asks an account to sign the terms, over whichever page asked for the wallet (`terms-acceptance.md`, "The window").
- **Disconnect**: the wallet button tells the open page through `useOnWalletButtonDisconnect` (`src/design/walletButtonDisconnect.ts`, listening on the `WalletButtonDisconnectContext` that `AppShell` provides); the swap screen uses it to start over, as it did with the old top nav's `onDisconnect`.

## When a read fails

A note that something did not load stays up until a read of it answers, on every page.
React Query's own `isError` does not: it goes back to false each time a query that never answered is asked again, for as long as that try and its retries run, so a note that follows it disappears and comes back on every poll.
`src/hooks/steadyRead.ts` holds what the hooks give their pages instead:

- `hasReadFailed(query)` says whether a query has failed and not answered since; `steadyRead(query)` gives its data with that as `isError`.
- `useSteadyRead(query, subject)` is for a query whose key moves while it asks after the same thing, such as one read at the block a vault page shows: a new block is a new query, which has not failed yet.
  It keeps the failure, the error and the last answer for `subject`, the key without the part that moves, until the subject answers; another vault, wallet or amount starts with none of them.
- An answer read before a failure stays on the page beside the note, where the page says how old it is.
  A quote is the exception: the USD Prime fee quote keeps only its failure (`useUsdPrimeFeeQuote`), so a request is never priced with an older one.
- What a page works out from the entries of a batch, such as the backing panel's reading, does not need this: a failed round stays the query's answer until the next one lands (`dfiusd.md`, "The backing panel").

Plain version: when the app cannot get something, it says so, and it keeps saying so while it tries again.
The message goes away only when the thing has loaded.

## The account block and the Account page

Decided in: `docs/decisions/2026-12-19-account-block-at-the-top-of-the-menu.md`, `docs/decisions/2026-12-20-account-holdings-greatest-first-without-zeros.md`, `docs/decisions/2026-12-20-my-account-capitalized-without-settings.md`, `docs/decisions/2026-12-26-account-total-counts-coins-chainlink-prices.md`.

- **The total** (`useAccountHoldings`, `src/pages/Account/useAccountHoldings.ts`) is the account's total value, one list of `AccountHolding`s, the same for the block and the page: the wallet's DFiUSD (`useAssetBalances`) where `RESERVE_MANAGER_AVAILABLE`, then one per `LISTED_VAULTS` entry, read together by `useListedVaultSnapshots` (`src/hooks/Vaults/useVaults.ts`) with the same queries as the vault's own page, so a vault open elsewhere is read once, and only while a wallet is connected, since the block is on every page.
  A vault position is `vaultHoldingInAssets` (`src/pages/Vaults/vaultFigures.ts`): the shares in the wallet at today's worth plus what waits in its requests, the same figure as the USD Prime page's Your deposits.
  It counts in dollars where the vault is `usd-prime` or its asset `isDollarAsset`; another vault shows in its own units and is left out of the dollars.
  Then each coin of DFiUSD's basket (`useBasketCoins`: brand order on v1, the reserve manager's own order on v2) at a dollar a coin, from the same `useAssetBalances` read, in the coin's own color.
  Then ether and every other coin of `WALLET_COINS`, on Ethereum mainnet only, at the chain's own prices (`useWalletCoins`; "The coins the total prices"); one the basket or the vault list also names is counted once, as theirs.
- **The list** (`holdings` from the same hook) is the page's: from the greatest dollar value to the least (`byGreatestValue`), then a holding with no dollar price, then what has not read.
  A holding worth less than a cent (`LEAST_DOLLARS_LISTED`), or one with no dollar price holding nothing, is counted but not listed; one that has not read or is a lower bound (`leavesOut`) stays, at any figure.
  A basket coin has no row until the wallet's balances answer, and the coins of `WALLET_COINS` none until theirs do; where that read fails before any answer, one row "Other coins" (`OTHER_COINS_UNREAD`) stands for them at `-`, and stays while the read is tried again.
  DFiUSD and the vaults take their colors from `PRODUCT_COLORS` before the sort, so a holding's color does not follow its place.
- `AccountTotal` is unread (shown `-`) while no wallet is connected, the v2 basket has not read, the coins of `WALLET_COINS` have not read, or any holding has not read; otherwise it is the sum in dollars, with "at least " before it (`formatAccountTotal`, `src/pages/Account/accountFigures.ts`) where a holding is a lower bound (`leavesOut`: requests not all read, or a frozen USD Prime wallet with settled requests to claim) or has no dollar price and holds more than nothing (`holdsWithoutPrice`).
  Dollars are cut to the cent (`formatDollarsHeld`).
- **Points** (`useWalletPoints`, `src/hooks/Indexer/useIndexer.ts`; `readWalletPoints`, `src/lib/indexer/indexer.ts`): the indexer's `GET /v1/points/{chainId}/{wallet}` with the wallet in lowercase, read every 30 seconds, only in a build with `VITE_INDEXER_URL`.
  The mainnet build names the live indexer, `https://dfi-indexer.bravolabs.xyz` (`.env.mainnet`), which serves the points campaigns recreated on Ethereum mainnet; the testnet build names none.
  `WalletPoints` is the total, `asOf` (the hour boundary the ledger is exactly as of, null before it starts) and each activity and pool's points, all in `10^18` units to a point; an answer of another shape is an error, and `unknown_chain` reads as no points served (`null`).
  `formatPoints` cuts to two decimals and groups ("7,199.99"), `formatPointsHour` writes `asOf` in the reader's time ("Dec 19, 9:00 PM").
- **The account block** (`src/design/AccountBlock.tsx`, `AccountBlock.module.css`, test id `account-block`), under the logo at the top of the side menu on every page, its text in line with the section headings under it.
  Connected, a link to `/account` (`aria-current="page"` there): "My Account", the short address (`truncateAddress`, `account-block-address`), the total with "total value" (`account-block-total`) and a points pill (`account-block-points`, "<points> points").
  Without a wallet, a button that opens ConnectKit's wallet list, saying "connect wallet", with the points pill at `-`.
  The points read `-` until they read, where the build names no indexer, and where the indexer serves none on this chain.
- **The Account page** (`src/pages/Account/Account.tsx`, test id `account-page`, in `account.module.css`), titled "My Account.":
  - Wallet: the full address (`account-address`) with a link to the network's block explorer (`account-explorer-link`) where it has one; without a wallet, "Connect a wallet to see your account." and a "connect wallet" button, and none of the panels below.
  - Total value: beside the title, where `WALLET_COINS` has any, an info icon "what is counted" (`account-total-info`) saying what the total counts and leaves out; the total (`account-total`), a bar split by each holding's share, and each listed holding in the same order (`account-holding`, `data-holding` `dfiusd`, `eth`, `other-coins`, or the vault's or the coin's lowercase address) with its value (`account-holding-value`: dollars, or its own units without a price, a vault's position in its asset, "at least" where it leaves some out, `-` unread) and its share of the total to a tenth of a percent (`account-holding-share`, `-` where the total is unread or zero or the holding has no dollar price); a wallet with nothing has the total alone.
  - Points, beside it on a wide screen: the total (`account-points`), "as of <hour>" or "not counted yet" (`account-points-as-of`), and each activity and pool (`account-points-row`); "Points are not served on this network yet." without an indexer or on a chain it does not serve, "Your points did not load. They show when they do." from when the read fails before any answer until one lands; a failed refresh leaves the last answer standing, with no note.
  - Vaults, where the section is shown: one `VaultPositionRow` per listed vault (`account-vault`), with the shares held (`account-vault-shares`), one share's value (`account-vault-share-value`, to `USD_PRIME_SHARE_PRICE_DECIMALS` for USD Prime), the same position figure and waiting lines as the vault card (`account-vault-position`, `describeWalletPosition` in `src/pages/Vaults/vaultFigures.ts`) and a link to the vault's page.
    A vault that did not answer for the connected wallet says so ("This vault did not answer. Its figures will show when it does."), with its shares and position at `-`; a share value read before the wallet moved to this account stays.

## The coins the total prices

Decided in: `docs/decisions/2026-12-26-account-total-counts-coins-chainlink-prices.md`.

- **The list** is `WALLET_COINS` (`src/constants/walletCoins.ts`), per network and empty on Sepolia and the devnet, where nothing is read.
  It is kept by hand, so a coin Chainlink prices that is not on it is not counted.
  Each `WalletCoin` has its symbol, address (null for ether), decimals, color and `price`: the `PriceFactor`s whose product is one coin's price in dollars.
  A `feed` is a Chainlink price feed, in dollars, ether, bitcoin or another priced coin, with its decimals and its heartbeat, the longest Chainlink lets it go without an update; a `redemption` is what one whole coin pays out by its own contract (`convertToAssets`, or wstETH's `stEthPerToken`).
  So stETH is one feed, rETH is rETH / ETH times ETH / USD, wstETH is its redemption times stETH / USD, and sDAI is its redemption alone, since it pays out a basket coin counted at a dollar.
- **The read** (`readWalletCoins`, `src/lib/walletCoins.ts`, through `useWalletCoins`, `src/hooks/useWalletCoins.ts`) is one Multicall3 call, every 30 seconds while a wallet is connected: the block's time, every balance, and every feed and redemption once however many coins share it.
- **A price is not used** where its feed did not answer, answered zero or less, or was last updated longer ago than its heartbeat and an hour (`LATE_UPDATE_GRACE_SECONDS`), by the block's time; the hour is for an update sent on time and mined late.
  A coin the wallet holds then has no dollar price (`dollars` null); one it has none of is worth zero whatever its price.
- **Adding a coin.**
  Check each of these on the chain, and never take an address from a search result:
  - the contract's own `symbol()` and `decimals()`;
  - the feed is on Chainlink's list for Ethereum mainnet and not marked for retirement, its `description()` names the pair, its `decimals()` match, and the heartbeat is the list's;
  - for a redemption by `convertToAssets`, the contract's `asset()` is the coin whose price follows it, or a basket coin;
  - the price worked out this way is within 2% of a market price from elsewhere, or, for a redemption coin no market price is published for (sUSDf), its redemption equals the rate Chainlink publishes for it;
  - the coin is in neither DFiUSD's basket nor the vault list, and is not a receipt for a deposit in a lending app, whose debts the total does not know;
  - its color stands out from the panel at 4.5 to 1 and is no other coin's.

Plain version: the app has a list of well-known coins, and for each one it knows where on the blockchain its price is published.
Every 30 seconds it asks, in one question, how many of each you have and what each is worth.
If a price is too old, it is not used, and you see the number of coins instead.

## Browser end-to-end tests

- The account and balance specs write the figures they expect with `browser-e2e/accountFigures.ts`, from the chain's raw units, never through the app's own formatting.
- `browser-e2e/appShell.spec.ts` (the `app` project, the local chain with USD Prime listed): built without a deployment record, the menu lists USD Prime (opening the USD Prime vault's page) under vaults alone, below the account block, and `/dfiusd` is not a page; the logo is in the window's top left corner, above the account block, on a desktop, with none in the top bar, and in the phone's open drawer, with the mark in the top bar while it is closed; every page (`/`, a vault's page, `/vaults`, which opens the USD Prime vault's page and leaves no history entry, `/account`, current in no section, and an unknown address, not found) opens in the shell on a desktop and on a phone viewport, with the right entry current, the drawer opening and closing with Escape on the phone, and the top bar's "connect wallet" in view and opening the wallet list; on a phone the menu moves between sections and folds away after each choice and on its close button; a connected wallet stays connected across sections, the account block opens the Account page with its address and its position in USD Prime, and the wallet button disconnects from a vault's page.
- `browser-e2e/account.spec.ts` (the `app` project): the account block's short address and total, worked out from the vault's own answers, and the Account page it opens with its title and its three panels, the same total, USD Prime's 100.0% share, its shares, one share's value and its position; shares in a withdrawal request still counted, with the request listed; the block in the phone's drawer, folding away once it opens the page; without a wallet, the block opening the wallet list and the page asking for one, with its title and no panel; a vault refusing every read leaving the totals `-`; a wallet with nothing listing no holding; a frozen wallet's position listed at "at least $0.00"; and the points `-` with no indexer.
- `browser-e2e/account.dfiusd.spec.ts` (the `dfiusd` project): a wallet holding DFiUSD, USD Prime and basket coins is given the sum of all three, the coins at a dollar each, with each holding's value and share and a row for each basket coin it holds; a wallet's holdings listed from the greatest to the least, without DFiUSD it has none of or a coin worth under a cent; and a vault that refuses every read listed last.
- `browser-e2e/account.indexer.spec.ts` (the `indexer` project): dfi-indexer run with a points schedule for the world's DFiUSD pool, one point a second for two hours; the pool's only liquidity provider sees the indexer's points beside the account block, on the Account page with the hour they are counted to and the pool's row, and in the phone's drawer.
- `browser-e2e/vaultsHidden.emptyList.spec.ts`: with an empty vault list the menu has the account block and no sections nav, on a desktop and in the phone's drawer.
- `browser-e2e/appShell.mainnetBuild.spec.ts`: the mainnet production build lists DFiUSD and USD Prime under the account block, opens on DFiUSD at `/` and at `/dfiusd`, and USD Prime and `/vaults` open the mainnet USD Prime vault's page.
- `browser-e2e/account.mainnetBuild.spec.ts`: the mainnet production build asks the live indexer's address for the connected wallet's points and shows a recorded answer of it beside the account block and, with its hour and each pool's points, on the Account page; and that the points did not load stays said while they are asked for again.
- `browser-e2e/accountWalletCoins.mainnetBuild.spec.ts`: on the mainnet production build, the holdings of the Nouns DAO treasury (ether, wrapped and staked ether, ENS and USDC) and of a wallet with DFiUSD, ether and USDC, each at its price, from the greatest to the least, with their sum on the Account page and beside the account block; the info icon's text; with an ETH / USD answer three hours old, the coins it prices in their own units and the total "at least" the rest; and with the read of the other coins refused, "Other coins" and both totals at `-`, the row staying while the read is tried again.
  It works the figures out itself, with integer arithmetic, from a recording per wallet of what mainnet answered at one block (`MainnetRecording`, `browser-e2e/mainnetRecording.ts`, saved in `browser-e2e/recordings/`), so it needs no network.
  A change that makes the app read something more of mainnet needs a new recording: run the spec with `E2E_RECORD_MAINNET_RPC` set to a public Ethereum RPC, such as `https://ethereum-rpc.publicnode.com`, and commit the files it writes.
- `browser-e2e/servedPages.mainnetBuild.spec.ts`: every page the mainnet production build serves (`/`, `/dfiusd`, the USD Prime vault's page and `/vaults`, `/account`, `/terms` and the five terms pages, and an unknown address) shows its heading and throws no uncaught error, and the linked tab icon has the colors of the logo's ring mark.
- `browser-e2e/terms.mainnetBuild.spec.ts`: `/terms` lists the five documents the footer links; the footer opens the General Terms, which link the DFiUSD, Mint User and USD Prime documents and name no savings product; the USD Prime schedule has its eight entries filled with no bracket left and links the privacy notice; the three linked pages agree on who qualifies and when a signed statement suffices; no Diversified Savings terms route is served; the DFiUSD Terms keep their September 2025 date and the Mint User Agreement says December 2026; the General Terms and the Privacy Notice say, in the approved words, that a visitor from a prohibited jurisdiction may view the app and not transact; at phone width, the headings of the General Terms, the DFiUSD Terms and the Mint User Agreement keep ordinary spaces between their words, and the USD Prime terms fit the screen and do not slide sideways; in a 1440px window, the words of `/terms` and of each document have the same empty space on the left as on the right; the DFiUSD Terms' second heading names the coin in full.
- `browser-e2e/networkName.testnetBuild.spec.ts` and `browser-e2e/networkName.mainnetBuild.spec.ts` (`browser-e2e/networkWords.ts`): the testnet and mainnet production builds each name their own network, and never the other's, in the top bar, the phone's menu, the line under connect wallet and the wrong-network screen, whose button moves the wallet there.
- How the tests are run: `vaults.md`, "Browser end-to-end tests".
