# The DFiUSD section

> **This file owns:** the swap, mint and redeem screen's two reserve contracts and how a network picks one (`RESERVE_MANAGER_ADDRESS`, `RESERVE_MANAGER_AVAILABLE`, `RESERVE_MANAGER_IS_V2`), the local deployment record (`VITE_LOCAL_DEPLOYMENT`, `LOCAL_DEPLOYMENT`, `parseLocalDeployment`), the basket the screen shows (`useBasketCoins`, `useReserveAssets`, `liveBasketCoins`), the wallet's balances on it and the mint limit worked out from them (`useAssetBalances`), the backing panel beside it (`ReserveBar`, `useReserveReading`), the redemption on v1 (`useBurnSteps`), mint and redeem through the v2 router (`src/hooks/ReserveManager/`), swaps through recorded pools (`RECORDED_SWAP_POOLS`, `recordedSwapRoute`, `plannedSwapFee`), the least a swap may pay (`SWAP_TOLERANCE_BPS`), what the form says when there is no price (`isUnansweredRead`), trying a stopped swap, mint or redemption again and the amount a swap's confirmed page states, the screen's words per network and its links per network (`EXPLORER_URL`, `RESERVE_PAGE_URL`, `viewTransaction`), the v1 wind-down notice above the screen (`DfiusdV1Notice`, `X_PROFILE`, `SUBSTACK`), buying and minting off on v1 (`V1_BUYING_AND_MINTING_OFF`), and the reserve figures under the screen (`src/design/reserves/`, `useReserveFigures`, `useDfiusdTrust`, `useProtocolActivity`, `src/hooks/Governance/`).
>
> **This file does NOT own:** the section's place in the menu and its routes (`shell.md`), the devnet wallet and the notice on a network without a reserve manager (`devnet.md`), or the reasoning, which the decision record holds.
>
> **If you find a claim in this file's scope stated somewhere else, the other copy is the one to change.**

Tier-1 anchor: `docs/app.md`, "The DFiUSD section".

Decided in: `docs/decisions/2026-12-10-dfiusd-section-on-the-devnet-through-the-v2-reserve-manager.md`, `docs/decisions/2026-12-18-dfiusd-page-says-v1-is-winding-down.md`, `docs/decisions/2026-12-20-no-audits-tag-on-tokens-and-vaults.md`, `docs/decisions/2026-12-26-swaps-land-up-to-0-05-percent-under-the-quote.md`, `docs/decisions/2026-12-28-trying-a-swap-again-takes-a-new-quote.md`, `docs/decisions/2026-12-31-trying-a-mint-or-redemption-again-takes-new-amounts.md`.

## Which reserve a network has

| Network          | `RESERVE_MANAGER_ADDRESS`                     | Contract           | Basket                                |
| ---------------- | --------------------------------------------- | ------------------ | ------------------------------------- |
| Ethereum (1)     | `0x8978F3A0227453Dd0821bC8A85e4bEF96DAF8327`  | v1 BackingPool     | `SUPPORTED_RESERVE_ASSETS`, fixed     |
| Sepolia          | the same address                              | v1 BackingPool     | `SUPPORTED_RESERVE_ASSETS`, fixed     |
| Local chain      | `reserveManager` from `VITE_LOCAL_DEPLOYMENT` | v2 reserve manager | read live (`useReserveAssets`)        |
| Local, no record | the zero address                              | none               | none; `/` is the notice (`devnet.md`) |

- `RESERVE_MANAGER_AVAILABLE` is false only where the address is the zero address; it gates the section (`shell.md`) and Account's DFiUSD balances.
- `RESERVE_MANAGER_IS_V2` is true only on the local chain with a record.
  It is fixed when the app is built, so `AppScreen` picks each mint and redeem hook once at module level and the rules of hooks hold.
- Reads both contracts answer the same way, and that both paths share: `getSpecificReservesScaled`, `getTotalReservesScaled`.
  `getAssetParams` is read on v1 only, since the v2 basket read already carries each target share.
  `getAvailableReservesScaled` is read on v2 only, for the redeem payout.

## The local deployment record

- `VITE_LOCAL_DEPLOYMENT` is the world's `deployment.json`, passed whole as compact JSON (`jq -c .`) when the dev server starts, read only when `VITE_CHAIN_ID` is 31337.
- `parseLocalDeployment` (`src/constants/localDeployment.ts`) takes `contracts.reserveManager`, `contracts.indexToken` (DFiUSD), `contracts.mintBurnRouter` and `swapVenue` (`quoter`, `universalRouter`, `permit2`, `pools`).
  It refuses a record for another chain id or without the reserve manager or DFiUSD; an incomplete swap venue becomes no venue, and a malformed pool is skipped.
- A record that does not parse logs a warning and the build behaves as if it had none.
- A devnet served to other devices is given it with its other settings (`devnet.md`, "Serving a devnet to other devices"), on a chain holding the same world (`devnet.md`, "The devnet chain").
  The full USD Prime devnet's start script (`.devnet/usd-prime/up.sh`, outside this repository) passes it to that devnet's v1 dev server on `:5188`.

## The basket

- `useBasketCoins` (`src/design/useBasketCoins.ts`) is the basket the screen, the reserve bar, the mini bar and Account show: `COINS` (brand order) on v1, and on v2 the reserve manager's `getCurrentAssetParams`, polled every 10 seconds, with each token's symbol read once and kept by address (`useReserveAssets`, ported from v2-interface).
- `liveBasketCoins` gives a live coin the colour of the coin it stands in for (mUSDC is drawn as USDC, by its symbol without the leading `m`), else a fallback colour; each coin counts as its own issuer.
- The reserve bar's coins link to their balance in the reserve on the network's explorer ("Links per network"), and nowhere on a network without one.

## The wallet's balances

`useAssetBalances` reads the wallet's balance of DFiUSD and of each coin in the basket, every 10 seconds.
The swap, mint and redeem screen (`src/design/AppScreen.tsx`) shows a balance as a number only once it has been read, cut to the cent, and as a dash until then and where its read failed.
A zero on the screen is therefore a zero the chain answered.

- The cut is made on the exact balance, a `BigNumber` up to the text, never on a float: 1.15 shows as 1.15, where a float cuts it to 1.14, and 2.20 less one unit of the 18th decimal shows as 2.19, where a float rounds it up to 2.20.
  For buying, selling and redeeming, the balance and max buttons fill in the balance shown, so they use every whole cent held and never ask for more than is held.
- An unreachable node leaves the hook's query successful with every entry marked failed, and one coin's read can fail while the others answer, so a failed read is told from its own entry: the hook gives that coin `''` for its balance.
- This holds for the pay line, the balances in the pay-with coin picker, each coin's balance on the mint list and "you can mint up to".
- "You can mint up to" is a dash while any balance or figure it depends on is unread.
  On v2 it is the most the balances cover, mint fee included ("Mint and redeem on v2", below), cut to the cent.
  On v1, where minting is off, it is the smallest balance divided by its coin's target share, less a cent, without the fee.
  Those target shares are the ones the backing panel draws (`useReserveFigures`).
- The balance and max buttons are off while there is no number to fill in.
- "amount is above your balance." is said only of a balance that was read.
  The review button stays off until every balance the amount is taken from has been read and covers it, so the missing message never lets an uncovered amount through.
- The balances come back by themselves with the next round that answers, and the mint limit with them.
  With the browser offline the balances' rounds pause instead of failing, so the last balances read stay on the screen.
  The backing panel's round fails offline instead, and on v1, where minting is off, it reads the target shares, so the mint limit is a dash there until the browser is back.
- `browser-e2e/dfiusdBalances.mainnetBuild.spec.ts` checks all four sides on the Ethereum build against a recording of mainnet (`browser-e2e/recordings/dfiusdForm.json`; making a new one is in `shell.md`, "Browser end-to-end tests"): the balances Ethereum answered, dashes once it stops answering, the balances again, and dashes from the start until its first answer.
  `browser-e2e/dfiusdBalances.dfiusd.spec.ts` runs on the v2 reserve manager, where buying and minting are on.
  It gives a wallet amounts a float cuts wrongly and checks each balance, the mint limit and what both buttons fill in on every side, then redeems all the DFiUSD and finds none left.
  It also refuses one read: one coin's balance, for the picker, the mint list, the mint limit and its return, the mint fee, for the mint limit and its return, and DFiUSD's balance, for selling and redeeming; each time the review button is on before the read fails, so only the unread figure can turn it off.

Plain version: the page shows your balance only when it has really seen it.
It shows every whole cent you have and never more than you have.
When you buy, sell or redeem, the max button uses all of them.
When it cannot see it, it shows a dash instead of zero, and it waits until it can before letting you go on.

## The backing panel

The panel beside the screen shows each coin's share of the reserve and says whether those figures are live.
`useReserveReading` takes them from the same round of reads as the reserve figures under the screen (`useReserveFigures`, below), so the bar, the table and the ring agree.

| Reading       | When                                                                          | The panel's label   | Each coin's share |
| ------------- | ----------------------------------------------------------------------------- | ------------------- | ----------------- |
| `loading`     | an answer is on its way, and there is none from the last 30 seconds           | "READING"           | a blank block     |
| `live`        | the latest round read every coin's holding and target, at most 30 seconds ago | "LIVE · hh:mm UTC"  | its share         |
| `unavailable` | a read failed, the holdings and the total disagree, or the browser is offline | "COULD NOT BE READ" | a dash            |

- Only a `live` reading carries figures and a time, so no other state can show them.
  Until then the bar's segments are grey and keep each coin's usual width (`s` in `coinData.ts`), which is never written out as a figure, in the names a screen reader reads or in the redeem form's coin list either.
- The time is when the latest round was read (`readAt`), so it moves on while the reserves stay the same.
  The status under the bar is announced to a screen reader when it changes, so the time in it is hidden from one; the panel's label gives the same time.
- A failed read is told from the batch's entries, not from the query's error: an unreachable node leaves the query successful with every entry marked failed.
- Offline, a round of reads fails like one to an unreachable node (`networkMode: 'always'`), so the last figures do not pass for read again while the first answer after coming back is on its way.
- A round is made every 10 seconds, also offline and in a hidden tab, and at once when the browser comes back online, so the panel comes back by itself.
- Figures older than three rounds (`LIVE_FIGURE_MAX_AGE_MS`, 30 seconds) are not live, whatever stopped the reads: a node that takes a request and never answers, a computer that slept, or a phone that suspended the tab.
  LIVE can therefore stand for up to 30 seconds after the last answer, with the time of that answer.
  A mint or redeem on v2 makes every figure on the page out of date, so the panel reads again before it says LIVE.
- On v2 the targets come with the basket, a read of its own (`useReserveAssets`), and the same age and failure rules hold for it.
- Under the bar (`src/design/ReserveBar.tsx`) a coin's percentage has its name's font size.
  Its mark and label stand under the middle of its segment, except the first coin's, which keep to the bar's left end, and the last coin's, which keep to its right end.
  Where the segments are narrow the labels take two rows.
  Decided in: `docs/decisions/2026-12-26-backing-bar-labels-in-one-size-under-each-segment.md`.
  `browser-e2e/reserveBar.mainnetBuild.spec.ts` checks, at four screen widths with the basket on target and at two of them with it off target, that the sizes match and that no name, percentage or mark touches another.

Plain version: the panel says LIVE and a time only when the app has just read what backs DFiUSD.
When it cannot read it, it says so and shows no numbers, and it keeps trying by itself.
Numbers it read a while ago, such as before the computer slept, do not count until it has read them again.

## Redeeming on v1

- `useBurnSteps` (`src/hooks/BackingPool/burnHook.ts`) asks the wallet for one transaction, `burn(amount, false, '0x')` straight at the BackingPool.
  The pool burns the caller's own DFiUSD and pays the coins out, so the redemption needs no approval, of DFiUSD or of a coin.
- `browser-e2e/dfiusdRedeem.testnetBuild.spec.ts` redeems 5 DFiUSD on a private copy of Sepolia's reserve (`vaults.md`, "Browser end-to-end tests") and checks that the review step names the redemption alone and that the wallet is asked for nothing else.

Plain version: on the real website, redeeming asks your wallet one question, and you never have to let the reserve take coins from you.

## Mint and redeem on v2

Ported from v2-interface's `src/hooks/ReserveManager` (`origin/main`), into `src/hooks/ReserveManager/`:

- `useRouterMintSteps` and `useRouterBurnSteps` (`routerHooks.ts`) prepare the wallet requests of a mint and a redemption, which `AppScreen` uses where the network's reserve is v2.
- The quote is v2's exact integer arithmetic: `mintRequirement` (target params, the compounding mint fee, `DECIMAL_SCALE`) and `burnPayout` (the burn fee, available and specific reserves).
- The mint limit ("you can mint up to") is `mostMintable`: the same sums solved backwards from the wallet's balances, so the fee and the contract's rounding up are counted.
  The balances cover that amount in every coin, and one unit of the 18th decimal more is more than they cover.
  A balance divided by its coin's target share alone comes out higher by the fee, and the form refuses it as above the balance.
  It counts only what the wallet holds: a mint can still be refused for the reserve's own limits, such as its ceiling (`getMaxReserves`).
  `browser-e2e/dfiusdBalances.dfiusd.spec.ts` compares it with the router's `previewMint` for three fees and wallets, presses it and max, mints that amount, and has one cent more refused.
- Mint: an approval to the router for each coin short of `mostToPay`, then `mint(amount, [], deadline)` as a dry run, then `mint(amount, mintMaxInputs, deadline)`.
- Redeem: an approval of DFiUSD to the router if short, then `burn(amount, false, [], deadline)` as a dry run, then `burn(amount, false, burnMinOutputs, deadline)`.
- Limits allow 1% (`LIMIT_TOLERANCE_PERCENT`) above the quote paid or below the quote received; the deadline is the chain's latest block time plus 1200 seconds (`deadlineFromChainTime`).
- The review lists each coin's amount (test id `dfiusd-review-coins`), because each has its own limit.
- When the mint or redemption itself stops, reverted or declined in the wallet, the app drops the amounts and allowances every one is prepared from and reads them again (`dropMintAndBurnReads` in `routerHooks.ts`, by the scope `MINT_BURN_READS_SCOPE`), also when the person has left the page.
  Until they arrive the amounts show "…" and "try again" is off; then it sends a new request, with limits from the amounts shown.
  That new amounts could not be read stays said while the page asks again (`shell.md`, "When a read fails").
  An approval that stops resumes where it stopped, and so do a mint and a redemption on v1, which has no limits (`REQUESTS_WITH_LIMITS` in `AppScreen.tsx`).
  When the wallet's answer is lost, the page and its message say the request may have been sent.
- A mint shows no amounts while the basket the page lists lacks a coin the mint takes (`useMintRequirement`), because the person would not be shown it.
- The review of a swap, a mint or a redemption says "amount is above your balance." and keeps its button off while the wallet is known to hold too little, before confirm and after a stop, as the form does.
- Each send simulates, estimates gas with 25% headroom, waits for the receipt and fails on a reverted status; errors decode with `routerCallAbi` (the router's, the reserve manager's and DFiUSD's errors).
- `browser-e2e/dfiusdMintRedeem.dfiusd.spec.ts` has the basket move ahead of a waiting mint and a waiting redemption in the same block, and tries each again at limits from the new amounts shown.
  It also withholds and refuses the new amounts after a declined request, has the new amounts take more of a coin than the wallet holds, leaves the page while a redemption waits, and loses the wallet's answer to one.

Plain version: when a mint or redemption fails, the page looks up how much of each coin it takes or pays now and shows it before you can try again.

## Swaps

- Ethereum: each coin trades in its own 0.01% pool against DFiUSD (`prepareSwapExactInputSingle`), unchanged.
- The local chain: only the record's pools (`RECORDED_SWAP_POOLS`).
  `recordedSwapRoute` takes the pair's own pool, else two pools through a coin both sides trade against (on the devnet, mUSDC), else no route.
  One pool quotes with `quoteExactInputSingle` and swaps with `SWAP_EXACT_IN_SINGLE`; two quote with `quoteExactInput` and swap with `SWAP_EXACT_IN` (`prepareQuoteAlongRoute` and `prepareSwapAlongRoute` in `src/lib/uniswapUtils.ts`).
- The least a swap may pay is its quote less 0.05% (`SWAP_TOLERANCE_BPS` in `src/hooks/BackingPool/swapHook.ts`), rounded down, on both.
  The review step's "you receive at least" row (test id `dfiusd-swap-least`) shows it rounded down to the cent: the newest quote's until confirm, then the one in the swap being sent.
  The "wallet requests" row (`dfiusd-wallet-requests`) keeps to the swap being sent the same way.
  Confirm stays off while the steps for the newest quote are prepared.
- When the swap step stops, reverted or declined in the wallet, the app drops every quote and prepared swap it holds and reads new ones (`dropQuotesAndSteps` in `swapHook.ts`), also when the person has left the page.
  Until they arrive the amounts show "…" and "try again" is off; then it sends the new swap, at the least shown.
  That a new quote could not be read stays said while the page asks again (`shell.md`, "When a read fails").
  An approval that stops resumes where it stopped; a mint and a redemption are in "Mint and redeem on v2", above.
  Nothing that stopped is asked for again before "try again" is pressed, also when the wallet changes network or account in between (`useStepRunner`).
- The confirmed page's "you received" is what the receipt's `Transfer` events sent the wallet (`amountArrived` in `swapHook.ts`), rounded down to the cent.
- The swap is followed with `waitForTransactionConfirmation` (`src/lib/transactionReceipts.ts`), so one canceled in the wallet before it is mined counts as stopped, not confirmed.
  When the wallet's answer is lost or the swap was replaced by something else (`mayHaveBeenSent`), the page says the swap may have been sent instead of that it did not go through.
- The swap is sent with 25% more gas than estimated, because a trade landing first can make it cost more.
- The swap deadline and the Permit2 expiry use the chain's time on the local chain (whose clock can lag the wall clock), with a 30-day Permit2 approval; Ethereum keeps the browser's time and one year.
- With no price, the form says why beside the balance:
  - "the pool can’t fill this amount. try a smaller one." when the quoter ran and refused the amount, and when the amount is too large for the quoter to be asked.
    The amount box is marked as wrong.
  - "couldn’t load the price. retrying." when the read was sent and no answer to it came back (`isUnansweredRead` in `src/lib/contractReverts.ts`), a node's own internal error included, which viem reports as a revert.
    The amount box is not marked, and "you receive" and the rate are dashes, a price from before a failed refresh included; a review already open keeps the amount it stated.
    An amount above the balance is said first, because that is known.
  - Review stays off in both, and the form asks for the price again every 20 seconds.
    What it says, and the dash, stay while it asks, until a read of the price answers (`shell.md`, "When a read fails").
    An amount typed again after its price failed starts with neither sentence, and shows "…" until its own tries end.

  Plain version: the page says the pool is too small only when the pool said so; when the connection failed, it says the price did not load.
- The fee line names the route's pools: "0.01% Uniswap pool fee" for one pool, "0.02% across 2 Uniswap pools" for two (`plannedSwapFee` before a quote).
- `browser-e2e/dfiusdSwap.dfiusd.spec.ts` swaps on the devnet build while another wallet's trade is mined first in the same block: a sale and a two-pool purchase that still land and state what arrived, one that reverts past the tolerance and is tried again at a new least, and a least that follows the quote until confirm.
  It also withholds the new quote after a swap that reverted, leaves the page while a swap waits and comes back once it reverted, declines a swap after the pool moved, moves the wallet to another network and back after one was declined, cancels one before it is mined, and loses the wallet's answer to one.
- `browser-e2e/swapPriceUnread.dfiusd.spec.ts` has the node turn down, break on and drop the price read on the devnet build, then answer it, and types amounts the quoter refuses.
  `browser-e2e/swapPriceUnread.mainnetBuild.spec.ts` does the same on the Ethereum build, where viem sends the price read inside a Multicall3 batch: a refusal comes back as a failed entry, with or without revert data, and a node's error fails the whole batch.

## Words per network

- `NETWORK_NAMES` (`src/constants/chain.ts`) states every network's own names, so none is shown under another's.
- `NETWORK_SENTENCE_NAME`: "Ethereum mainnet", "Sepolia testnet", or "the DiversiFi devnet" on the local chain; the connect note and the wrong-network text use it.
- `NETWORK_SWITCH_NAME`: the wrong-network button says "switch to Ethereum", "switch to Sepolia" or "switch to the devnet".
- The forms carry no explanatory sentences: what swap, mint and redeem do, how the review's amounts are worked out and how to switch networks sit behind the shared info icon (`shell.md`, "The shell") beside the tabs (test id `dfiusd-mode-info`), the review title (`dfiusd-review-info`) and the wrong-network title (`dfiusd-network-info`).
  The connect note stays in view, because it says no funds move.

## Links per network

- `EXPLORER_URL` (`src/constants/chain.ts`) is the network's own block explorer, as viem names it: `https://etherscan.io` on Ethereum, `https://sepolia.etherscan.io` on Sepolia, and null on the local chain, which has none.
  The reserve contract has one address on Ethereum and Sepolia, so a link to the other network's explorer opens the other network's reserve.
- Every link to a transaction, an address or a token balance starts with it: the reserve bar's coins (`coinUrl`), the addresses under the reserve figures (`AddressLink`), the wallet on the Account page (`src/pages/Account/Account.tsx`), the done screen's transactions link and the "View tx" button on each swap, mint and redeem message (`viewTransaction`, `src/lib/viewTransaction.ts`).
  Where it is null, none of them is drawn.
- `RESERVE_PAGE_URL` (`src/design/coinData.ts`) is the website's reserve page, `https://diversifi.tech/#reserve`, on Ethereum, and null on every other network, because that page reads Ethereum's reserve.
  Where it is null, the screen leaves out both "check the reserve" links: under the backing panel's reserve bar and on the done screen.
- `browser-e2e/explorerLinks.testnetBuild.spec.ts` and `browser-e2e/explorerLinks.mainnetBuild.spec.ts` (`browser-e2e/explorerLinks.ts`) check the testnet and mainnet production builds: every explorer link on the start page, and the link to the reserve page on Ethereum only.
  The testnet spec also redeems 5 DFiUSD on a private copy of Sepolia's reserve (`vaults.md`, "Browser end-to-end tests") and presses "View tx".

Plain version: on the test website, links open the test network's pages, and nothing there offers the real reserve as if it were the test one.

## The v1 wind-down notice

`DfiusdV1Notice` (`src/design/DfiusdV1Notice.tsx`) is the first thing on the page, above the screen and the backing panel, a row of its own in the warning colour.
Decided in: `docs/decisions/2026-12-18-dfiusd-page-says-v1-is-winding-down.md`.

- It shows where `RESERVE_MANAGER_IS_V2` is false, so on Ethereum and Sepolia (the v1 BackingPool) and not on the devnet (the v2 reserve manager).
- Its words: "DFiUSD v1 is winding down." and "subscribe for updates on the v2 release.", with an info icon (test id `dfiusd-v1-notice-info`) saying the subscribe button opens DiversiFi's Substack in a new tab with the email filled in.
  The icon's text opens under the notice on the notice's own border edges, its words in line with the notice's.
- On a phone the notice keeps to the page's width (`min-width: 0`), and the email field and subscribe button take the notice's width.
- The form is a GET to `${SUBSTACK}/subscribe` in a new tab, its field named `email`, which Substack's page reads into its own email field; the field is `type="email"` and required, so the browser holds back an empty or malformed address.
  The address reaches Substack only in the URL of the page the person opens, and stays in the browser's history; nobody is subscribed until they press Subscribe there.
- "follow on X" opens `X_PROFILE`, the address the footer's X link uses, in a new tab.
- `X_PROFILE` and `SUBSTACK` live beside `SITE` in `src/design/coinData.ts`.
- `browser-e2e/dfiusdWindDown.mainnetBuild.spec.ts` checks the words, the X address and the Substack address the subscribe button opens, on the Ethereum build; `browser-e2e/dfiusdWindDown.dfiusd.spec.ts` checks the devnet's v2 page has no notice.

Plain version: on the real website, the top of the DFiUSD page says the first version is winding down, and lets people sign up on Substack or follow on X to hear about the next one.

## Buying and minting off on v1

`V1_BUYING_AND_MINTING_OFF` (`src/design/AppScreen.tsx`) is true where `RESERVE_MANAGER_IS_V2` is false, so on Ethereum and Sepolia and not on the devnet.
Decided in: `docs/decisions/2026-12-18-dfiusd-page-says-v1-is-winding-down.md`.

- Buying (a swap paying a coin for DFiUSD) and minting are off: the amount field, the balance and max buttons and the pay-with coin picker are disabled, the pay box is faded to half opacity (`.boxOff` in `src/design/app.module.css`), and the review button stays off.
- Above that review button a line reads "DFiUSD v1 is being deprecated.", with a warning dot and an info icon (test id `dfiusd-v1-deprecated-info`) saying buying and minting are off and DFiUSD can still be sold or redeemed.
- Selling and redeeming are unchanged, and the swap tab opens on selling and the mint and redeem tab on redeeming; the flip buttons still reach buying and minting, which show the line.
- The swap screen's connect wallet is unchanged.
- `browser-e2e/dfiusdWindDown.mainnetBuild.spec.ts` connects a test wallet on the Ethereum build and checks buying and minting are off with the line, and selling and redeeming take an amount without it; `browser-e2e/dfiusdWindDown.dfiusd.spec.ts` checks the devnet opens on buying and takes amounts for buying and minting, with no line.

Plain version: on the real website people can no longer buy or mint DFiUSD; those two choices are greyed out with a line saying the first version is being retired, and selling or redeeming still works.

## The reserve figures

`ReservePage` (`src/design/reserves/`) sits under the screen, ported from v2-interface's reserve page with the same rules and words, in v1's design.
Plain version: below the buttons, the page shows what backs DFiUSD and who can change it.

| Panel, in page order                                                    | v1 pool | v2 reserve manager |
| ----------------------------------------------------------------------- | ------- | ------------------ |
| Total reserves, collateralization, asset count, max drift               | yes     | yes                |
| What each savings fund has drawn, and surplus                           | no      | yes                |
| Trust strip: price now, mint open or paused, burn always open           | no      | yes                |
| Allocation change under way (folded)                                    | yes     | yes                |
| Scheduled governance changes (basket, fees, never-freeze)               | no      | yes                |
| Reserve assets with target and drift, and composition                   | yes     | yes                |
| Protocol activity: mints, burns, volume and fees over 24 hours or 7 days | no      | yes                |
| Who runs DFiUSD (folded)                                                | no      | yes                |

- The composition is drawn by `AllocationRing`, the ring every vault's investments use (`vaults.md`, "The investments pie").
- `useReserveFigures` reads totals, supply, surplus and each asset's holding in one batch.
  An asset's share is of the coins held (`getAvailableReservesScaled`) on v2, the same measure the reserve bar uses, and of the total on v1.
  On v2 the total also counts what savings funds have drawn, and `useReserveDraws` splits that by fund.
- Surplus is the reserve manager's `getSurplus` (total reserves less DFiUSD supply).
- The trust strip names no audits; the footer links the published report (`shell.md`, "The shell").
- `useDfiusdTrust` takes the price from the single recorded Uniswap pool holding DFiUSD (`DFIUSD_PRICE_POOL`); with none or several, no price is shown.
- Protocol activity is read from the reserve manager's logs from the record's deploy block (`useProtocolActivity`).
  When they could not be read, its "Try again" button asks at once, and is off and says "Reading…" while any try runs.
- What each panel says of a read that failed stays until one answers (`shell.md`, "When a read fails").
- Scheduled changes and roles come from the timelock named by the record (`TIMELOCK_ADDRESS`) and the contracts' role events (`src/hooks/Governance/`).
- Savings funds are named from the deployment record and `VITE_LOCAL_EXTRA_FUND_RECORDS`, a JSON array of further records.

## The reserve figures' tests

`browser-e2e/dfiusdReserve.dfiusd.spec.ts` runs in the `dfiusd` Playwright project, whose server builds the app with the deployment records of the test chain.
Its backing panel tests refuse the page its chain, hold the answers back, let it answer again, take the browser offline and hide the tab, and check what the panel says each time, also for a moment.
Two more check that every panel's note that it could not be read, and the swap form's, stays while the page asks again, and goes once it is answered.
`scripts/usd-prime-e2e-chain.sh` loads the saved DiversiFi world (`DIVERSIFI_WORLD_DIR`) into its private anvil before deploying the USD Prime Vault on it.
`browser-e2e/dfiusdReserve.mainnetBuild.spec.ts` checks which panels the Ethereum build has, and that with Ethereum unreachable the backing panel says so and no coin's usual share shows as a figure.
