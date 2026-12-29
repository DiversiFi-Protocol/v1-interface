# DFiUSD is a section on the devnet, through the v2 reserve manager, in a grouped menu

Status: decided.
The menu heading "other vaults" below is superseded by `2026-12-12-usd-prime-page-says-shares-with-logos-and-shows-no-description.md`.
Superseded in part also by `2026-12-26-swaps-land-up-to-0-05-percent-under-the-quote.md`: a swap's minimum output is now its quote less 0.05%, on Ethereum too, no longer the quote itself.
Decided by Stephen, 2026-12-10, reviewing the devnet build: the app must hold everything the main app (v2-interface) has, and the DFiUSD screen, missing on the devnet, must be a section under a "diversified tokens" heading.
In the plan that followed he chose a menu grouped under headings and adding the devnet's DFiUSD contracts to the build.
The details below (the record passed whole as one setting, the live basket, the router limits, the swap routes, the section's name and path) were chosen by the agent that built it, porting v2-interface's `origin/main` with the same rules.

## Question

The devnet runs DiversiFi's v2 contracts: the reserve manager (`ReserveManagerV2`), DFiUSD, the mint-burn router and Uniswap v4 pools, all named in the world's deployment record.
v1's app knew only the v1 BackingPool, so on the devnet it hid the swap, mint and redeem screen and said DFiUSD was not on the network (`2026-12-09-app-screen-says-when-dfiusd-is-not-on-the-network.md`).
How should the devnet show DFiUSD, and where does it sit in the menu?

## Decision

- A build for the local chain reads the deployment record from one setting, `VITE_LOCAL_DEPLOYMENT`, fixed when the app is built: the reserve manager, DFiUSD, the mint-burn router, and the Uniswap v4 quoter, router and pools.
  With it, the chain's reserve is the v2 reserve manager; without it, the chain has no reserve manager and `/` keeps the notice.
- Ethereum and Sepolia keep the v1 BackingPool path unchanged.
- On v2 the basket is read from the reserve manager while the app runs (`getCurrentAssetParams`), never fixed in the build.
- On v2, mint and redeem go only through the mint-burn router, with a limit per coin (at most 1% above the quote paid, at least 1% below it received) and a deadline 20 minutes after the chain's own time, after a dry run with no limits.
- On the devnet, swaps go only through the recorded pools: the pair's own pool, or two pools through a coin both sides trade against.
  The minimum output stays the quote, as on Ethereum.
- The section is `dfiusd`, titled DFiUSD, at `/dfiusd` and at `/`, shown wherever the network has a reserve manager.
- The side menu groups its sections under headings, in order: diversified tokens, diversified savings, other vaults, your money.
  DFiUSD sits under diversified tokens, Vaults under other vaults, Account under your money; a heading with no section on the network is not drawn.

## Reasoning

- The record is the devnet's one source of its addresses; passing it whole keeps the app from drifting from the chain it reads, the same rule as the vault list (`2026-12-09-local-vault-list-fixed-at-build.md`).
- v2's basket can change on chain after a build, and v2-interface learned that a basket fixed at start-up misses a newly added coin; reading it live avoids that.
- The router is how v2 mints and redeems with limits a user agreed to; calling the reserve manager directly would skip them.
- Only recorded pools are used, because anyone can open a pool at any price.
- The grouped menu matches the sections the main app has and has room for the ones still to come (diversified savings).

## Alternatives considered

- Keeping the notice on the devnet: rejected by Stephen's review; the devnet must show DFiUSD.
- A fixed basket for the devnet, written in `tokens.ts`: rejected; it goes stale when the basket changes on chain.
- Minting and redeeming straight at the v2 reserve manager: rejected; it skips the router's per-coin limits and deadline.
- Finding swap pools on chain: rejected; an unrecorded pool can quote any price.
- One setting per address instead of the whole record: rejected; more settings to keep in step with the record.
- A flat numbered menu: replaced by the grouped menu Stephen chose.

## Consequences

- `RESERVE_MANAGER_AVAILABLE` and `RESERVE_MANAGER_IS_V2` (`src/constants/contracts.ts`) replace `DFIUSD_POOL_ON_CHAIN`.
- The devnet's start script passes the world's `deployment.json` as `VITE_LOCAL_DEPLOYMENT` to the v1 dev server.
- This record supersedes in part `2026-12-09-app-screen-says-when-dfiusd-is-not-on-the-network.md` (the notice now shows only without a reserve manager) and `2026-12-09-one-app-shell-with-a-section-config.md` (the section's name, its path and the menu's shape).

Plain version: the test network now shows the DFiUSD screen.
The app learns the test network's DFiUSD contracts from the file that recorded them, asks the contract which coins back DFiUSD, and mints and redeems through the same helper contract the main app uses, with the same safety limits.
The side menu now puts its parts under headings.
