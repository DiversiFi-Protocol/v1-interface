# The Vaults section

> **This file owns:** the vault list and its per-network config, the routes and nav entries of the Vaults section, the USD Prime depositor page as v1 implements it (what it reads, routes and sends, and what it leaves out), its investments pie and what it reads from the indexer, the pages of the other vault kinds, how the wallet's requests are listed, the browser end-to-end tests and their chain, the ABI sync, and the Cloudflare deploy and preview settings.
>
> **This file does NOT own:** the USD Prime contracts' rules (dfi-vaults' `docs/usd-prime-vault.md` and its `docs/reference/usd-prime-*.md`), or the reasoning behind the page's design, which v2-interface's docs and this repository's decision records hold.
>
> **If you find a claim in this file's scope stated somewhere else, the other copy is the one to change.**

Tier-1 anchor: `docs/app.md`, "The Vaults section", "The USD Prime depositor page" and "Testing".

## The vault list

- `src/constants/vaults.ts` owns the list: `VAULT_KINDS` (`erc4626`, `erc7540`, `queued-withdrawal`, `usd-prime`), `VaultEntry`, `parseVaultList`, `LISTED_VAULTS` and `VAULTS_SECTION_SHOWN`.
- An entry holds only what the chain cannot say: `address`, `kind`, a reviewed `description`, an optional http(s) `link`, an optional `estimatedReadySeconds` (kept for `erc7540` and `usd-prime`), and the `depositScreener` and `withdrawalScreener` a `usd-prime` vault requires, with its optional `lens` (`UsdPrimeLens`: the deposit fee quote, the queue positions and the projected rate; see "The USD Prime page" for what the page lacks without it).
  Name, symbol, asset, decimals and every figure are read from the chain.
- `parseVaultList` reads the shared shape `{ "vaults": [...] }` that dfi-vaults' `script/usd-prime-devnet.sh` writes, and leaves out, with a logged reason, an entry whose address is not an address, whose kind has no adapter, which has no description, which is `usd-prime` and does not name both screeners, or which repeats an address.
- Public networks: `VAULTS_BY_PUBLIC_CHAIN` in `src/constants/vaults.ts`.
  Mainnet (1) lists the USD Prime Vault: `address`, `depositScreener`, `withdrawalScreener` and `lens` are the `core`, `depositScreener`, `withdrawalScreener` and `lens` of dfi-vaults' `deployments/usd-prime-1.json` (vault `0xDF1114D093e5998EA4141ff755f8eF237aC4A48c`, lens `0xF4C73145F6bAcb9FAEcc728bc650B9EAd76F8886`), with the project owner's one-sentence description of what it invests in, and no `link` or `estimatedReadySeconds`.
  Sepolia (11155111) lists nothing.
  Decided in: `docs/decisions/2026-12-21-usd-prime-listed-on-mainnet.md`.
  On the devnet the USD Prime page shows no description ("The USD Prime page").
- The local chain (31337): `VITE_LOCAL_VAULTS`, the list as JSON, read when the app is built or served; unset or unreadable is an empty list.
  Decided in: `docs/decisions/2026-12-09-local-vault-list-fixed-at-build.md`.
- `src/lib/vaults/adapters.ts` holds one adapter per kind (`VAULT_ADAPTERS`): its ABI, and how its asset and share token are read.

## Routes and navigation

- `/vaults/:vaultAddress` (`VaultPage.tsx`) is one vault's page, and refuses an address the list does not name rather than reading it.
  There is no page listing every vault: `/vaults` opens the side menu entry's vault page (`OpenMenuVault`), replacing itself in the history.
  Decided in: `docs/decisions/2026-12-18-vaults-address-opens-the-menu-vault.md`.
- The side menu's `vaults` entry is titled USD Prime and opens the USD Prime vault's page (`USD_PRIME_VAULT`), or the first listed vault's where the list has no `usd-prime` entry (`MENU_VAULT`).
  The other listed vaults have their pages but no menu entry.
- The route, and the section's entry in the side menu, exist only when `VAULTS_SECTION_SHOWN` is true: the `vaults` entry of `APP_SECTIONS` is gated on it (`shell.md`, "The section config").
  Decided in: `docs/decisions/2026-12-09-vaults-section-hidden-while-the-list-is-empty.md`.
- The Vaults pages render in the app shell (`shell.md`, "The shell") and draw only their own `<main>`, in the DiversiFi app design (`src/design/design.css` tokens, `src/pages/Vaults/vaults.module.css`).
- The Account page lists the wallet's position in each listed vault with `VaultPositionRow`, worded by `describeWalletPosition`, and counts it in the account total through `vaultHoldingInAssets` (`shell.md`, "The account block and the Account page").

## The USD Prime page

Decided in: `docs/decisions/2026-12-09-usd-prime-depositor-page-ported-from-v2.md`.

Ported from v2-interface `origin/main` after PR #124, keeping its behavior, test ids and, outside the request forms' titles and share wording, its words:

| v1 file                                                                         | From v2-interface                                                                                                      |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `src/lib/vaults/usdPrime.ts`                                                    | `src/lib/miscVaults/usdPrime.ts`, reading the moved views from the lens                                                |
| `src/lib/vaults/usdPrimeSteps.ts`                                               | `src/lib/miscVaults/usdPrimeSteps.ts`, naming both request forms' transactions without the share token's code          |
| `src/lib/vaults/overview.ts`, `history.ts`, `withdrawalSteps.ts`                | `src/lib/miscVaults/overview.ts`, `history.ts`, `src/lib/withdrawalSteps.ts`, the parts `usd-prime` uses               |
| `src/lib/vaults/steps.ts`                                                       | `stepOf`, the refusal sentences and `vaultFailureMessage` of `src/lib/miscVaults/steps.ts`                             |
| `src/lib/transactionReceipts.ts`                                                | `src/lib/transactionReceipts.ts`, unchanged                                                                            |
| `src/lib/vaults/amounts.ts`                                                     | `parseAmountInput`, `amountAgainstHeld` and the amount formatting of `src/lib/amountInput.ts` and `src/lib/numbers.ts` |
| `src/hooks/Vaults/useVaults.ts`, `useUsdPrimeFeeQuote.ts`, `waitingPosition.ts` | `src/hooks/MiscVaults/`, the `usd-prime` parts                                                                         |
| `src/hooks/Vaults/useWalletNetwork.ts`                                          | the wallet's network check and switch of `useTransactionFlow`                                                          |
| `src/pages/Vaults/*.tsx`                                                        | `src/pages/Vaults/`, redrawn in the v1 design                                                                          |
| `src/abi/usdPrime*.ts`                                                          | generated by `scripts/sync-usd-prime-abis.mjs`, ported from v2's                                                       |

What it does:

- Takes from the lens a deposit's fee (`quoteDepositFee`), what is ahead of a queued request in the vault's deposit and redemption queues (`depositAssetsAhead`, `redeemSharesAhead`), the share value (`sharePrice`, at the snapshot's block) and the cash the vault could pay out now (`pool().liquidity`, read with every share waiting in both withdrawal queues as `UsdPrimeCash`).
  The vault answers none of them by those names.
  The lens is used only once its `vault()` is the listed vault (`findOwnLens`, shared by these reads and the projected rate).
  An address it answers with is kept while the page is open; a failed, reverted or empty read is not, and is asked again.
  With no lens listed, another vault's, or an address that is no lens, a deposit request cannot be quoted or sent, a queued request shows nothing about what is ahead or what cash it waits for, the withdrawal form has no Available now line or split, and the share value is the vault's `convertToAssets` of one share.
  A lens read that fails costs only its own figure in the same way: the rest of the snapshot, withdrawals, cancels and claims work as usual.
- Reads, at one block (`useVaultSnapshot`, every 10 seconds and after every confirmed transaction): the vault's name, symbol, asset, total deposits (the value of all shares), share value, the wallet's shares and balances (`readVaultOverview`), and the USD Prime state (`readUsdPrimeState`): fees, the deposit switch, minimums, screening fees, whether the venue's balance reads, the wallet's whitelist and freeze status, claimable amounts, returned and refundable USDC, allowances and requests.
- A `usd-prime` vault whose entry names a `lens` shows **Projected rate** in place of Rate: `UsdPrimeLens.investments().projectedNetAprWad`, read by `useProjectedRate` at the snapshot's block, apart from the snapshot so the forms, balances and Account page never wait for it (the last block's rate stands in with an `updating` tag until the new one lands, its own `partial` tags and warning staying with it, and total deposits take their tag only from this block's reads), stated as yearly growth compounded each second (`e^apr - 1`, the basis measured rates use), with no detail line.
  Its info icon (`vault-page-rate-info`) says it is projected from today's investments and their rates, that late borrowers count at 0%, and gives the rate before the performance fee (`projectedAprWad`).
  While the lens's venue slice is `Impaired` (Aave's balance or rate could not be read), total deposits and the projected rate carry a `partial` tag.
  A missing balance leaves the total too low and both rates off either way; a missing rate leaves the total right and the rates too low (dfi-vaults' `docs/reference/usd-prime-lens.md` owns why).
  A lens that does not answer, or whose `vault()` is not the listed vault, shows `Could not read`, and the rest of the page still loads; a failed read is tried again every 10 seconds, and the words stay until one answers, at that block or a newer one (`shell.md`, "When a read fails").
- Without a lens, and for every other kind, the rate is measured from the share price's growth over up to 30 days, never under 7 (`measureYearlyRate`); a newer vault says it is not measurable yet, and one whose start price the node no longer holds (the devnet after a restart) says it is not measurable here.
  The start price at block 0 is read at `earliest`, because this app's viem (2.23) sends a call at block `0n` as one at the latest block.
- Routing: a whitelisted wallet requests at the core vault, any other at the screener; `screenersVerified` requires each screener's `core()` to be this vault and the vault to whitelist it, and without it a screened request is refused before anything is sent.
- Beneath the vault's title sit its addresses, each labelled: the vault, and the share token when it is a separate contract (`vault-page-address`, `vault-page-share-address`); a vault that is its own share token shows one line.
- Every amount and fee percent on the Vaults pages shows two decimals (`formatUnitsWithSymbol`, `formatHeldAmount`, `formatWadPercent`); only share value, one share's worth in the asset, keeps four, and six, all of USDC's, on USD Prime's page (`formatSharePrice`, `USD_PRIME_SHARE_PRICE_DECIMALS`), or the asset's own decimals when it has fewer, so its slow growth stays visible, and the withdrawal split button names whole USDC (below).
  A nonzero amount too small for two decimals shows enough decimals for two significant digits rather than 0.00.
  Decided in: `docs/decisions/2026-12-13-usd-prime-page-words-match-what-the-contracts-do.md`.
- On the devnet (chain 31337) no description box sits under the title of a `usd-prime` vault: its `description` and `link` are not drawn. Public networks and the other kinds' pages show theirs (`vault-page-description`).
  Decided in: `docs/decisions/2026-12-12-usd-prime-page-says-shares-with-logos-and-shows-no-description.md`.
- One bar, Vault info (`vault-info`), holds the vault's figures (the asset with the share token's symbol beneath it, total deposits, share value, the rate and your deposits, the wallet's shares as their worth in the asset, on USD Prime's page with what is in its requests too, below), then any frozen or venue notice, the line for scheduled admin changes and the deposits-off line, with the warning before a loss above the figures ("Warnings and past losses"); USD Prime's fee figures (`usd-prime-fees`), the investments ("The investments pie"), what moved the share value ("Warnings and past losses") and, for a screened wallet, the route its requests take and what screening costs sit behind an Expand details button (`vault-info-details`), closed when the page opens.
  A whitelisted wallet gets no route text; the page's `usd-prime-actions` carries the route as `data-route` (`vault` or `screened`).
- The deposit and withdrawal request forms sit first below the Vault info bar, above the claims and the wallet's requests.
  Side by side they stand at one height (`requestForms`), with each form's notes and buttons at its foot, so the withdrawal form's extra Available now line leaves both forms' buttons level; stacked at phone width, each keeps its own height.
  Decided in: `docs/decisions/2026-12-18-usd-prime-settles-in-one-month-with-level-request-forms.md`.
- Each request form shows its title, "Request deposit" or "Request withdrawal", with an info icon (`InfoTip`, test id `usd-prime-deposit-info`, or `-withdrawal-`) and the amount.
  The deposit form counts in the asset's symbol and the withdrawal form in "shares", and neither form names the share token's code.
  The amount's label, the held balance and the minimum show the token's logo before its name (`TokenName`): `public/currencies/usdc.png`, or `public/brand/usd-prime-share.svg`, the favicon's ring mark with a P in place of its dot.
  Decided in: `docs/decisions/2026-12-12-usd-prime-page-says-shares-with-logos-and-shows-no-description.md`.
  On one line beneath the field sit the minimum (the vault's, plus the screening fee for a screened request, in shares for a withdrawal) and the expected fee, from the contracts' own quotes (the lens's `quoteDepositFee`, the vault's `quoteRedeemFee`) plus the screening fee, shown as `-` until an amount is quoted.
  With no wallet connected, the forms show a screened request's figures, since a new saver's wallet is not whitelisted.
  Decided in: `docs/decisions/2026-12-26-usd-prime-forms-count-the-screening-fee-before-a-wallet-connects.md`.
  The line below shows what the request is expected to receive at today's price (`-expected-received`): for a deposit the shares its USDC after fees buys (`convertToShares`), written as "shares" after the share logo, for a withdrawal the USDC its shares are worth (`convertToAssets`) less fees.
  Fees that could not be quoted are said so where the button is kept off (`-blocker`), until this amount is quoted (`shell.md`, "When a read fails").
  The form carries no explanatory sentences: how requests are settled, the estimated wait and the minimum's reason sit in the title's info text, shown on hover, keyboard focus or a tap.
  The expected fee has its own info pop-up (`-fee-info`, an `interactive` `InfoTip`, which a press pins open): fees can rise before settlement, a fee above the max fee then hands the request back, whole for a whitelisted wallet, less the screening fee for a screened one and "less any screening fee" while no wallet is connected, the screening fee for a screened request, with "Wallets on DiversiFi’s approved list pay no screening fee." while no wallet is connected (the title's info text adds it then too), and the max fee, set automatically to twice the expected fee, rounded up to a cent (`defaultMaxFee`).
  A Modify button there turns the max fee into a field (`-max-fee`), and a successful request closes it again; a max fee below today's expected fee is refused.
- On USD Prime's request forms, Max fills the balance as the form shows it, two decimals, and the quote and the request use exactly what it picked, to the last unit, even after the balance is read again, and like a typed amount it is quoted and sent only when above zero, so Max on an empty balance leaves the form as an empty field does; typing the balance as shown means all of it too (`amountAgainstHeld`), said under the field (`-held-note`) when typed and not after Max.
  Decided in: `docs/decisions/2026-12-13-usd-prime-page-words-match-what-the-contracts-do.md`.
- USD Prime's withdrawal form shows, under the expected USDC received, **Available now** (`usd-prime-withdrawal-available`, `UsdPrimeCash.availableNow`): the lens's `liquidNow` (idle USDC plus what Aave would hand back now) less `convertToAssets` of every share waiting in the vault's redemption queue, and for a screened wallet or none connected, at the withdrawal screener too.
  It is 0.00 while the vault cannot read its Aave balance (it then settles nothing), and reads `-` when the lens read fails.
  It starts with "At least" while it is only a floor (`UsdPrimeCash.isFloor`): Aave's cash did not read (`venuePayableKnown` false, counted as nothing), or the screened route counts withdrawals waiting to be checked whole, their screening fees too, which never reach the vault's queue.
  Its info icon (`-available-info`) says what it counts, that it is today's figure and not a promise, that withdrawals are paid whole and in order so a larger request waits, or over a floor that a larger one may still be paid, and why a floor may be low.
  When the shares the request would queue (less the screening fee's shares) are worth more, the figure turns amber (`data-over`) and one line says so (`-over-available`), that it "may be" more while the figure is a floor.
  Decided in: `docs/decisions/2026-12-13-usd-prime-withdrawal-form-says-what-can-be-paid-today.md`.
- Then a primary **Split: X now, Y later** button (`usd-prime-withdrawal-split`) sits over a secondary **Request it whole** (`-submit`).
  The first part is what Available now less 0.5% of today's cash (`SPLIT_MARGIN_DIVISOR`) buys in shares, plus the screening fee's shares, capped so the second keeps the vault's minimum; no split is offered when a part is under the minimum, does not quote, is quoted above its most-accepted fee, or would be refused as worth no more than its fees.
  That last rule is the one the contract taking the part applies (`UsdPrimeFeeQuote.worthMoreThanFees`), as for a request sent whole: the withdrawal screener weighs its flat fee and the vault's fee on all the part's shares, before the screening fee is taken (dfi-vaults `UsdPrimeWithdrawalScreener.requestRedeem`).
  X and Y are each part's expected USDC after its fees in whole USDC, rounded down; the field and expected line keep two decimals.
  One press sends one exact approval of the whole amount where one is needed, then both requests in order, each with the typed max fee if modified, else twice its own expected fee.
  The expected fee's info text then says what the two requests are expected to pay in fees together, each one's max fee and their sum (`-split-fees`), since each pays its own fees under its own max fee.
  Max fees there, in the form's max fee (`-max-fee-value`) and on each request's row (`usd-prime-request-max-fee`) are shown to their last unit (`formatExactUnitsWithSymbol`), never rounded to cents.
  If the first request was sent and the second surely was not, the form says so (`-split-outcome`), names the second's failure, and puts exactly the second part's shares in the field.
  If either request may have been sent (`mayHaveBeenSent`), the field is emptied instead, so nothing can be sent twice, and the form says which request to check.
  Both request forms and the one-press buttons (claims, cancel, requeue) run through the store the other kinds use (`transactionFlows.ts`, `useVaultFlow`), keyed by vault, form and wallet, and a row's cancel or requeue also by its request's place, direction and id (`requestKey`, as the vault numbers deposit and withdrawal requests apart), with what the form held and the split being sent kept with the flow, so leaving the page and returning keeps the buttons locked while it runs and the outcome above once it ends.
  The form takes a finished send's outcome into its field in the same render that first sees it, and `useVaultFlow`'s `isRunning` stays true for a send that succeeded until `onSucceeded` has cleared the field, so no render offers the amount just sent with its buttons unlocked.
  Decided in: `docs/decisions/2026-12-13-usd-prime-withdrawal-form-says-what-can-be-paid-today.md`.
- An approval, when needed, is for exactly the request's amount, said before it is sent.
- Every step is simulated from the wallet first, sent with a quarter more gas than estimated, followed to its receipt, and a refusal is named in plain words (`VAULT_REFUSAL_SENTENCE`).
  None of those sentences says that nothing was sent, since a refusal can follow a confirmed approval or a request mined and reverted.
- The wait for a receipt (`waitForTransactionConfirmation`) has no deadline, retries through node errors, follows a sped-up transaction, says the transaction is still pending after a minute, and names a cancelled or replaced one (`TransactionNotConfirmedError`) instead of saying nothing changed.
- A wallet that answers a send with any error but a refusal may have sent it all the same, so the step fails with `SendOutcomeUnknownError`, which says it may have been sent and to check the wallet before trying again, never that nothing was sent.
  `mayHaveBeenSent` is true for it and for a replaced or unfollowable transaction; on USD Prime's request form such a failure of the request itself empties the field, and a failure toast for a flow no page shows (`useVaultFlow`) says the action "was not confirmed" instead of "did not go through".
- Each request row says when the wallet made it: for a request a screener approved into the vault, the time on the screener's record, since the vault records the time of approval (`readUsdPrimeState`).
  Where that screener record is not read (it is past the newest `REQUESTS_SHOWN`, or the request was requeued under a new id), the row says when it joined the vault's queue instead (`UsdPrimeRequest.timeIsQueueEntry`), and the list says requests are processed in the order they joined their queue.
  Its title adds ", checked" only once DiversiFi has checked it (`UsdPrimeRequest.checked`): approved, turned down or handed back at the check, never while it waits to be checked, after a cancel (a requeued request's old id included), or while held aside before its check.
  A returned row says what came back (`usdPrimeStatusWords`): "Handed back whole, with no fee" for a whitelisted wallet's request and for one a screener returned at its check, and "Handed back, less the screening fee" for a screened request the vault returned at settlement, since its check had already kept that fee (dfi-vaults' `docs/reference/usd-prime-fees.md`, "The maximum fee").
  A settled row whose claim waits says "Claim it above", where the claims panel sits.
  Decided in: `docs/decisions/2026-12-13-usd-prime-page-words-match-what-the-contracts-do.md`.
- An open withdrawal's row says what it is worth today (`usd-prime-request-value`), and every open row says what it waits for (`usd-prime-request-waits-for`): DiversiFi to check it and to settle it, and for a withdrawal either that today's cash covers it or how much more cash it needs by today's figures (`UsdPrimeRequest.cashShortfall`: the value of every share ahead and its own, less `liquidNow`, left out while that is unknown).
  A withdrawal waiting to be checked behind others there says it "may need up to" that much (`UsdPrimeShortfall.isUpperBound`), since those count whole, their screening fees too, so it may need nothing more.
  A deposit waiting to be checked while deposits are off waits for deposits to reopen, since its check calls the vault's `requestDeposit`, refused then.
- Your deposits on USD Prime's page is the worth of the shares held plus what is in the wallet's requests (`describeUsdPrimeDeposits`, from `waitingPosition`), with "In your withdrawal request", "Includes X in your requests" or "In your requests" beneath it (`vault-page-position-detail`), and "At least" when some requests are past the newest read.
  While the wallet is frozen with settled requests to claim, the vault reads what they pay as nothing (`maxMint`, `maxWithdraw`), so the figure reads "At least" and the detail says it leaves out what is ready to claim.
  Decided in: `docs/decisions/2026-12-13-usd-prime-withdrawal-form-says-what-can-be-paid-today.md`.
- Cancel shows where the contracts allow it: a vault request the wallet owns while queued, a screener request while it waits to be checked, never while the wallet is frozen.
- A frozen wallet is told so and its requests show as held aside; once unfrozen, a held-aside request offers "Send back to the queue" (`requeue`).
- How a withdrawal works draws the four steps with the wallet's current step (`usdPrimeWithdrawal`).
  It follows the wallet's open withdrawals where it has some, and the whitelist, which decides only the next request's route, otherwise.
  With no wallet connected it shows the screened route, the one a new saver's request takes.
  Decided in: `docs/decisions/2026-12-28-usd-prime-withdrawal-steps-show-the-check-before-a-wallet-connects.md`.
  Each step says what the Cancel buttons of the wallet's requests at it say (`showsCancel`, so never while the wallet is frozen), and says nothing where those differ.
  Cancelling gives the route's rule only while every request follows that route and shows Cancel as the rule says; otherwise, as for a frozen wallet, a request held aside or a direct request beside a screened one, it says each request shows Cancel while it can still be cancelled.
  For a screened route the first step is "Request and check", where a withdrawal still at the screening contract is marked, so the settlement step's "Cannot be cancelled" marks only requests already checked; a withdrawal held aside while the wallet is frozen is marked at no step.
  The settlement step says the vault operator settles the queue in the order requests joined as capital becomes available, and gives "One month" as its time, with "One month after the request." as the typical wait, wherever the list sets no `estimatedReadySeconds`.
  One month is the settlement time DiversiFi gives savers; the contract's own figure is one day, on purpose, meaning the typical wait when the vault already has the cash (`TYPICAL_SETTLEMENT_SECONDS`, which the lens answers as `settlementDelaySeconds()`), and the page does not read it.
  Decided in: `docs/decisions/2026-12-13-usd-prime-page-words-match-what-the-contracts-do.md`, `docs/decisions/2026-12-18-usd-prime-settles-in-one-month-with-level-request-forms.md`, `docs/decisions/2026-12-26-usd-prime-contract-keeps-one-day-on-purpose.md`.
- The deposits-off notice (`usd-prime-deposits-closed`) is one line, "Deposits are off", "Deposits are off until then" beneath a scheduled loss, or "Deposits are off until it lands" once that loss can run.
  Its info icon says DiversiFi keeps deposits off while it writes a loss into the share value and switches them on when it is ready to take money, and that withdrawal requests stay open; it does not mention launch.
  Decided in: `docs/decisions/2026-12-13-usd-prime-page-words-match-what-the-contracts-do.md`, `docs/decisions/2026-12-14-usd-prime-page-warns-savers-before-a-loss.md`.
- Claims: settled deposit shares, settled withdrawal USDC, returned deposits (`claimReturnedAssets`) and screening refunds (`claimRefund`).
- Left out: v2's devnet tools, every operator, admin and borrower control, and the history indexer's share-price chart and vault activity table.
  v2's devnet wallet came over for devnet builds only (`docs/reference/devnet.md`).

## Warnings and past losses

Decided in: `docs/decisions/2026-12-14-usd-prime-page-warns-savers-before-a-loss.md`.

- `useUsdPrimeOutlook` reads what could lower the share value next, at the snapshot's block and apart from the snapshot (`readUsdPrimeOutlook`, `src/lib/vaults/usdPrimeOutlook.ts`): every borrower's position and terms, the late ones' calls, the shares minted and the high-water mark, and what waits in its `admin()`.
  It needs no lens.
  It gives back the snapshot it was read beside (`UsdPrimeOutlookRead`), and everything said from it uses that snapshot's total, fees, wallet and deposit switch, so no figure mixes two blocks.
  The page works the warning out once (`describeLossWarning`, in `VaultPage.tsx`) for the box and the deposits-off line alike.
  While a newer block is read, the last block's answer for the same wallet stands in: the box carries an `updating` tag on its border (`usd-prime-warning-updating`), and the bar's heading one beside the block (`vault-outlook-updating`), also before the first answer and while a newly chosen account's figures are read, so a page that has found nothing yet does not read as one with nothing to warn of.
  A read that came back short is tried again every 10 seconds.
  When nothing of a newer block can be read, the last block's warning still stands, tagged, with `usd-prime-outlook-unchecked` under it (`hasFailed`): the page still knows of that loss, and there may be more.
  When only the late loans or only the timelock cannot be read, the rest of that block is the answer: a warning that came from the part not read leaves the page, and `usd-prime-outlook-unchecked` takes its place and names that part.
  A waiting `writeDown` or `closeBorrower` keeps its box without the loans, as below.
  When the wallet moves to an account whose figures cannot be read, the last account's warning goes, since the amounts in it were that account's, and `usd-prime-outlook-unchecked` stands in its place until the losses have been checked for the new one.
- What waits in a timelock is read by `readWaitingCalls` (`src/lib/vaults/timelockQueue.ts`), which the DFiUSD section's pending changes share: `CallScheduled` without a later `CallExecuted` or `Cancelled`, then `getTimestamp` of each operation still left, where 0 or 1 means it no longer waits.
  The scan runs from the timelock's creation block through `logScan.ts`, with its progress kept in the browser's local storage.
  `logScan.ts` gives what it kept of blocks that did not read again apart from what it read (`unverified`), and never past the block shown: a reorganisation may have replaced those blocks, or a node may be behind the one read last.
  There a kept `CallScheduled` still has the timelock asked about its operation, and a kept `CallExecuted` or `Cancelled` counts for nothing, since the call may still wait.
  A call is one by its operation and its index in it, so one scheduled both on a replaced block and on a newer one is listed once.
  `getMinDelay` is read first, so an admin that is no timelock reads as one the page could not check rather than as one with nothing waiting.
- A loss is worked out in the order the waiting calls can run: `writeDown` below what is counted, or `closeBorrower` with something counted.
  The box's headline opens with "If no more is repaid", since a repayment before it runs, or earlier in the same operation, makes the loss smaller, or nothing.
  While the loans cannot be read, a waiting `writeDown` or `closeBorrower` keeps its box and its date, named as the write-down or the loan closing it is rather than as a loss, and the box says that what it takes, if anything, can't be worked out.
  The share value before and after comes from `assetsOfShares` (`src/lib/vaults/usdPrimePricing.ts`), the vault's own conversion, with the performance fee not yet taken counted as the vault counts it.
- What a late payment puts at risk is the unpaid part of the calls past their deadline, less what is already written off the loan, and never more than is counted.
  What is written off comes from the vault's events (`writtenOff` of `readShareValueMoves`, below), asked for only when a loan is both late and written down, and in a query of its own, so neither a scheduled loss nor a late borrower waits for a scan of the vault's whole history.
  It is not taken from `owed` less `counted`: that difference holds late fees and penalty interest too, charged under terms that a borrower may since have replaced.
  Until those events have read up to the snapshot's block, the figure is the most it could be (`isAtMost` of `lossIfNeverPaid`): the box then says "no less than" of the share value and "up to", rounded up, of the saver's own amount, or of the USDC while Aave cannot be read.
  It turns into the estimate once they have, and a read that failed is tried again every 10 seconds.
  The block shown and the newer one on its way each ask for those events, so the page can be reading them for two blocks at once.
  `logScan.ts` runs scans of one history one at a time, each from where the last one got to.
  A scan whose block is no longer wanted stops waiting for events still unanswered, keeps the ranges answered before them and lets the next one start, and no scan shortens what is kept.
- The saver's own amount is "at least" a figure rounded down when some of the wallet's requests are not read, and is said to be unknown when what was read would lose less than a cent, since the rest may be all the wallet has.
- The box is `UsdPrimeWarning.tsx` (`usd-prime-warning`, `-title`, `-detail`), with its words in `usdPrimeWarningWords.ts`; `usd-prime-outlook-unchecked` stands under it, or in its place when there is no warning, from when a read fails until one answers.
  Its info text opens under the whole box, as wide as the box, and stays open while the pointer crosses the box to it.
- The line for the other changes (`usd-prime-scheduled-changes`) lists each behind its info icon (`usd-prime-scheduled-change`), with its words in `usdPrimeChangeWords.ts`: the vault's admin functions, an upgrade of its code (`upgradeToAndCall`, which the generated ABI does not have), the screeners' fee settings and the timelock's delay and roles.
  Fees, minimums and rates are compared as the contracts hold them and given to their last digit, so a change the two decimals shown elsewhere would hide is still named.
- What moved the share value (`ShareValueMoves.tsx`, `share-value-moves`) is read by `readShareValueMoves` from `WrittenDown`, `WriteDownCleared`, `Repaid`, `Forgiven`, the `BorrowerLedger` the vault writes straight after a `Forgiven`, and `BorrowerClosed`, scanned from the vault's creation block, and shows the newest five blocks of them, each with the vault's conversion at the block before and at its own.
  A `Repaid` counts only the part of its `gain` that undoes a loss the loan's write-downs took and no repayment has brought back; the rest is late interest and fees.
  A `Forgiven` lowers that count to what is still owed beyond the counted part, which its `BorrowerLedger` gives: debt that was let go cannot come back, so a late fee paid afterwards is not listed as a loss paid back.
  Its own `BorrowerLedger` is the one at the next log position: the next one in the answer can be a later repayment's, of the same loan in the same transaction.
  A `Forgiven` whose `BorrowerLedger` is missing from an answer makes that range of blocks one that did not read, rather than one that left nothing counted.
  The kept scan is named by the events it asked for, so a page that asks for another event reads the history again instead of taking an older scan as whole.
  A `WriteDownCleared` ends that count, after the `Repaid` next to it in the same transaction when a repayment is what cleared it.
  A `BorrowerClosed` is a loss of what was still counted; what was owed beyond it is not listed as forgiven, since the claim on the borrower goes on off the chain.
  A node that no longer holds those blocks' state leaves their share values out.
- `whyNotYearly` (`src/lib/vaults/shareValueMoves.ts`) decides whether a 30-day growth may be a yearly rate, for the indexer's rate, the rate measured from the chain and the no-lens page's Rate alike (`describeUsdPrimeRate`); until the events have read, the figure waits rather than showing a yearly rate first.
  The events must reach the block of the window's last price (`readThrough`, how far `logScan.ts` got); a price newer than that gives a plain change.
  When nothing of a scan's newest blocks reads, `readThrough` is the remembered anchor, the only kept block whose hash was checked: the blocks after it may have been replaced by a reorganisation, so what was kept of them is left out of the list and of the rate, and the list says a change may be missing.
  The rate measured from the chain ends at the snapshot's block, so the events the page reads reach it.

## The investments pie

Decided in: `docs/decisions/2026-12-10-usd-prime-investments-inside-expand-details.md`.

- `UsdPrimeInvestments.tsx` sits in `vault-info-details` after the fee figures, for a `usd-prime` entry with a `lens`, and is mounted only while the section is open.
- `useLensInvestments` reads `UsdPrimeLens.investments()` and `borrowers()` at the snapshot's block, after checking the lens's `vault()`.
  The pie and the projected rate share one `investments()` read per block, since each call walks every borrower; `borrowers()` is its own read, so its failure leaves the rate.
  `fromUsdPrimeLens` (`src/lib/vaults/usdPrimeInvestments.ts`) turns them into slices: Cash, Aave v3, then each borrower, named by `BORROWER_NAMES` (`src/constants/borrowers.ts`) keyed by its decoded on-chain label, else by the label, else `Borrower <id>`.
- `AllocationRing` (`src/design/AllocationRing.tsx`) draws any `AllocationSlice[]` (`src/design/allocation.ts`, the shape of `IDFIVault.Allocation`; `fromAllocations` adapts any vault's `allocations()`): the ring, one row per slice with share, amount, rate and a `late` or `impaired` tag, and the chosen slice's figures.
  A segment or its row chooses a slice; it opens on Aave v3.
- A slice's rate is what it earns now, as yearly growth (`formatSliceRowRate`); a borrower with a late call reads `paused`, since the vault counts no interest on its loan while any call is late, and the lens reads its rate as 0.
- The legend stays beside the ring only while it has room for the names as well as the figures, and otherwise moves under it; a narrow pie puts each row's amount and rate on a second line, and names and tags never break inside a word that fits on a line.
- Figures listed: for Aave, the balance and the supply rate; for a borrower, owed, the late part, open calls, the next deadline, the agreed and penalty rates, draw room and the notice period.
  The agreed and penalty rates read as the terms state them (10.00% a year), and each info icon gives what that comes to over a full year with interest added every second (10.52%).
  The late part's info icon says the vault counts no interest on the loan while any repayment is late, and that the borrower still owes it.
  Each figure's info explanation opens under its value, within its column, so the value stays readable, and stays open while the pointer crosses the value to it.
  Decided in: `docs/decisions/2026-12-13-usd-prime-page-words-match-what-the-contracts-do.md`.
- While the venue slice is `Impaired`, a warning stands above the pie and the total and the 30-day rate carry `partial`; a balance or rate the lens could not read says `Unknown`, never zero, and so does Aave's share while its balance is unread.
  The lens answers 0 for an unreadable figure and marks the slice impaired for either, so a figure it gives that is not 0 is shown as it is.
  A 0 beside that mark is checked by `readVenueReads` against the venue itself: it is shown only when the venue answers 0, and reads `Unknown` otherwise.
- **30-day rate** (`usd-prime-past-rate`), beside the pie and never in the bar.
  Its label and info text give the days it was measured over once it is measured: fewer than 30 for a young vault, more where no block or price sits near 30 days back.
  A build with `VITE_INDEXER_URL` reads the indexer's `/v1/share-price/{chainId}/{vault}` (`src/lib/indexer/indexer.ts`) and `pastRateOf` (`src/lib/indexer/growth.ts`) applies the window: 30 days once there are 30 days of prices, since the first price from 7, nothing under 7, on a 365-day year.
  A build without one measures it from the chain (`measureYearlyRate`).
  With a one-time loss in the window it is the plain change instead, labelled a change over the same days ("Warnings and past losses").
- With an indexer, each borrower also lists Lent, Repaid, Written down and Net earned from `/v1/usd-prime-borrowers/{chainId}/{vault}` (`useBorrowerHistory`).
  Net earned is repaid plus what the vault counts on the borrower, less what it was lent, with the counted figure read from the lens at the block the totals run through.
  It is not the indexer's `gain`, which is only what was paid beyond the counted figure, and counted interest makes none.
- An indexer that does not answer reads `Unavailable` and is asked again every 30 seconds; the rest of the pie stands.
  Figures read before it stopped answering stay, each tagged `stale`, as a 30-day rate measured from the chain does when reading it again fails.

## The other vault kinds

Decided in: `docs/decisions/2026-12-10-other-vault-kinds-ported-from-v2.md`.

- `erc4626` (`InstantVaultActions.tsx`): deposit, and withdraw by shares (`redeem`) or by an amount of the asset (`withdraw`, capped by `maxWithdraw`), quoted with the vault's `preview*` calls.
- `erc7540` (`RequestVaultActions.tsx`): deposit and withdrawal requests, claims once settled, each waiting request with when it was made, and a ready time only where the list sets `estimatedReadySeconds`.
- `queued-withdrawal` (`QueuedWithdrawalActions.tsx`): instant deposit, a withdrawal request paid from the next epoch once the vault holds the asset, the claim, and where the vault's asset is (`queueTiming.ts`).
- The `erc7540` and `queued-withdrawal` pages draw a withdrawal as four steps with the wallet's current step (`withdrawalSteps.ts`).
- Transactions run through a store outside the page (`transactionFlows.ts`, `useVaultFlow`), so leaving a page and returning keeps the form busy until the transaction ends, and after a success until the form has cleared what it sent; USD Prime's page uses the same store.
- Approvals are for exactly the amount sent, and an amount that comes to no shares or no asset is refused before it is sent.
- Waiting requests are found from the vault's event logs from its creation block (`requests.ts`, `logScan.ts`), with the scan's progress kept in the browser's local storage.
  One kept of a block that may since have been replaced only has the vault asked about it: it is listed when the vault holds it for this wallet, with the vault's own amount.
  When it was made, and so when a queued withdrawal is payable from, comes only from its event, so that date is said to be unread until the event reads again.

## Requests and their history

The `usd-prime` kind:

Decided in: `docs/decisions/2026-12-09-vault-requests-read-from-the-contracts.md`.

- The wallet's requests are read from the contracts' own lists, `depositRequestsOf`, `redeemRequestsOf` and each screener's `requestsOf`, the newest 25 of each kind (`REQUESTS_SHOWN`), with each record's status, amounts, fees, time and what is queued ahead of it.
- A screened request the operator approved is listed once, from the core vault, with what was asked for and the screening fee kept.
- The vault page counts requests still waiting as part of the wallet's position (`waitingPosition`), in Your deposits on USD Prime's page.
- There is no vault-wide activity history and no share-price chart, only the short list of what moved the share value ("Warnings and past losses"); the indexer is read only for the investments figures ("The investments pie").

## Browser end-to-end tests

- `pnpm e2e:chain` (`scripts/usd-prime-e2e-chain.sh up`) builds a dfi-vaults checkout (`USD_PRIME_CONTRACTS_DIR`, default `../dfi-vaults`) with `forge build --skip test`, starts anvil on `E2E_CHAIN_PORT` (default 8591), runs dfi-vaults' `script/usd-prime-devnet.sh` against it (`script/DeployUsdPrime.s.sol`, then the operator opens deposits), and writes `.env.e2e.local` (`VITE_LOCAL_RPC_URL`, `VITE_LOCAL_VAULTS`, `E2E_USD_PRIME_RECORD`, `E2E_USD_PRIME_START_BLOCK`, `E2E_DIVERSIFI_WORLD_DIR` and the world's records).
  Every heavy command runs through `machine-resources`; `pnpm e2e:chain:down` stops the chain.
- `pnpm test:browser` (`playwright.config.ts`) serves the app nine times, each its own Playwright project, from `E2E_APP_PORT` (default 5191) upward: in Vite mode `e2e` (`.env.e2e`, chain 31337) with the chain's list on port 5191; the same with the chain's DiversiFi records on 5195 for `*.dfiusd.spec.ts`; the same with no lens in the list on 5196 for `*.noLens.spec.ts`; the same with `VITE_LOCAL_VAULTS` empty on 5192 for `*.emptyList.spec.ts`; the same with the devnet wallet on 5193 for `*.devnetWallet.spec.ts`, opened as `http://devnet.test:5193` (`browser-e2e/servers.ts`, `PLAIN_HTTP_HOST`, mapped to 127.0.0.1 by Chromium's `--host-resolver-rules`) and reaching the chain through the site's `/chain-rpc` (`SITE_CHAIN_RPC_PATH`), which its dev server forwards to the chain (`devnet.md`, "Serving a devnet to other devices"); and a mainnet-mode production build given the devnet wallet's settings, written to `node_modules/.e2e-mainnet-build` and served by `vite preview` on 5194, for `*.mainnetBuild.spec.ts`; and the app told of an indexer on `E2E_INDEXER_PORT` (default 8592) on 5197 for `*.indexer.spec.ts`; and a testnet-mode production build, written to `node_modules/.e2e-testnet-build` and served by the site's own Worker with testnet's settings on 5198, for `*.testnetBuild.spec.ts`; and a build for the test chain that also lists a vault of the world's that settles at once, written to `node_modules/.e2e-jurisdiction-build` and served by the site's own Worker on 5199, for `*.jurisdiction.spec.ts` (`country-check.md`, "Browser end-to-end tests").
- The `indexer` project's specs run dfi-indexer itself (`browser-e2e/indexer.ts`): a copy of the `DFI_INDEXER_DIR` checkout (default `../dfi-indexer`, packages installed) under `.e2e/`, from the vault's deploy block, on a private PostgreSQL started by `DFI_BOT_STATUS_DIR`'s `scripts/transactions-db.sh` (default `../dfi-bot-status`).
  `startIndexer` takes an optional points schedule (`PointsSchedule`, dfi-indexer's `DFI_POINTS_SCHEDULE_FILE`), written under `.e2e/`; without one no schedule is named, so nothing earns points.
- `browser-e2e/explorerLinks.testnetBuild.spec.ts` starts a second anvil itself (`browser-e2e/sepoliaCopy.ts`) on `E2E_SEPOLIA_COPY_PORT` (default 8593), with Sepolia's chain id, from the saved copy of Sepolia's DFiUSD reserve in `browser-e2e/recordings/sepoliaReserve.json`: the contracts and balances one block held.
  Running that spec with `E2E_RECORD_SEPOLIA_RPC` set to a public Sepolia RPC forks the newest block instead and writes what the run read of it over the saved copy; it is needed when the page reads something new.
- `browser-e2e/wallet.ts` injects an EIP-6963 test wallet that forwards transactions to anvil's unlocked accounts and connects through the app's own wallet list; `browser-e2e/test.ts` reverts every test's chain snapshot and blocks requests to any host but 127.0.0.1, localhost and `PLAIN_HTTP_HOST`.
  When a test fails, `browser-e2e/chain.ts` leaves its snapshot open and `withMiningPaused` leaves mining off, so `test.ts` reverts once the page is closed, drops any transaction still waiting and only then resumes mining: a test that fails mid-send leaves no block behind on the reverted chain.
- `browser-e2e/usdPrime.spec.ts` covers: the side menu entry and the list, both forms' fee pop-ups with no wallet connected, both forms' figures with no wallet connected against the same amounts once a screened or a whitelisted wallet connects, the withdrawal steps with no wallet connected against those of a screened wallet once it connects, the menu heading, the request forms' titles, token logos and share wording with no description box, the withdrawal steps' one month and settlement words with the two request forms at one height, both forms' words after a cancelled share approval, withdrawal request or deposit request, a whitelisted deposit settled and claimed, with its row pointing up to the claim button, a screened deposit with its fees approved, settled and claimed, called checked only once checked and keeping the time it was made, a screened deposit rejected, a screened deposit and a screened withdrawal handed back at settlement less the screening fee, and a whitelisted deposit handed back there whole, each as its form's fee pop-up and its row say, a screened deposit handed back whole at its check, as its row says, a screened deposit refused in plain words, with no USDC taken, when the vault's fee outgrows it while the wallet's USDC approval confirms, a whitelisted withdrawal by Max (the balance as shown, exactly what it picked sent after the balance grows), Max on an empty balance asking for nothing, and a screened withdrawal each settled and claimed, the screened one marked on the request-and-check step until checked, the steps agreeing with a queued request's Cancel button after the wallet leaves the approved list, cancelling a screened deposit, a screened withdrawal and a whitelisted request, a deposit and a withdrawal with the same id each keeping their own Cancel through a declined and a pending cancel, a cancelled request never called checked, a frozen wallet's withdrawal with no Cancel on its row or in the steps, and once held aside marked at no step with Cancelling still pointing to its row, the steps and Cancelling pointing to each request when the wallet's withdrawals differ in route or in whether they can be cancelled, and while it is frozen, a screened request sent back to the queue no longer called checked under its old id, a screened request whose screener record is not read saying when it joined the vault's queue, a waiting request with what is ahead and how long it waited, a frozen wallet held aside and requeued, deposits switched off with the notice's words, a request declined in the wallet, the projected rate matching the lens and dropping when a borrower's call goes late, the partial marking while Aave's balance or rate cannot be read, the share value taken from the lens's `sharePrice` to six decimals, and from the vault's conversion while that read fails, claim, cancel and withdrawal working while the lens's `vault()` or queue reads fail, no rate, share value, deposit fee or queue position taken from a lens that belongs to another vault, a waiting withdrawal with the shares ahead of it, a rate kept from the block before marked as updating, with each partial warning on its own figure as Aave fails or recovers, a failed lens read recovering on an idle chain, Available now for a listed and a screened wallet against the lens's cash and the queues, its floor while Aave's cash cannot be read, with its info icon saying a larger request may still be paid and the whole request still offered, the split offered, sent and settled for a listed and a screened wallet (one exact approval, the first part paid and the second waiting), each part's max fee and their sum shown to the last unit, an edited one included, and sent as shown, no split offered when its margin, on a pool where what is left would otherwise make both parts and with both those parts already quoted by the form, takes all that is available now while the whole request can still be sent, Request it whole waiting with its shortfall, a split whose second request is declined putting the rest back in the field, a split's first or second request or a whole request whose wallet answer is lost said to have maybe been sent with nothing left to resend, no send button left pressable for even one render with an amount just sent, or with more than a declined second part, a split sent while the page is left staying locked on return, announced as not confirmed while away, and saying what became of it on return, no request the screener would refuse for its fees offered whole or as a split's part, the waiting rows' value, max fee and what they wait for, deposits off included, an upper bound behind withdrawals waiting to be checked saying it may need up to that much more cash, Your deposits counting shares in a withdrawal request, and leaving out a frozen wallet's claims.
  `browser-e2e/usdPrime.noLens.spec.ts` covers, on a list that names no lens, the measured rate on a node that no longer holds the vault's early state, the refusal of a deposit that cannot be quoted, a withdrawal form with no Available now line or split sending a large withdrawal whole, and the warning of a scheduled loss and the rate as a plain change after one.
  `browser-e2e/vaultsHidden.emptyList.spec.ts` covers the hidden section; the shell's own specs are listed in `shell.md`, "Browser end-to-end tests".
  `browser-e2e/usdPrime.devnetWallet.spec.ts` covers the devnet wallet over plain http with the chain reached only through the site and its own port refused (connect, a whitelisted deposit requested, settled and claimed, a change of account, a reload, the refusal when the RPC is not the devnet, and connecting again once an unreachable RPC answers), and `browser-e2e/devnetWallet.mainnetBuild.spec.ts` its absence from the mainnet build (`docs/reference/devnet.md`).
- `browser-e2e/usdPrimeInvestments.spec.ts` covers the pie appearing only inside Expand details, its rows against the lens, a borrower that has not accepted its terms named `Borrower <id>`, choosing a slice by ring or row, the agreed and penalty rates as the terms state them with their info text opened under each value and kept open as the pointer crosses the value, a late borrower read as paused, every name and late tag on one line in 1280 and 1440 wide windows and names wrapped only between words at phone width, Aave's balance or rate unreadable, and the 30-day rate measured from the chain.
  `browser-e2e/usdPrimeInvestments.indexer.spec.ts` covers the indexer's 30-day rate, with a loss just before the window, one inside it and a price newer than the page's node has seen until the node catches up with the repayment after a loss behind it, and borrower totals, and both reading unavailable while it cannot be reached, also while it is asked again.
- `browser-e2e/usdPrimeOutlook.spec.ts` covers the warning against the same loss booked on the chain: one scheduled loss until it lands, several, a cancelled one and one a repayment makes smaller, a late borrower until it pays, after a write-down with the vault's events still being read (a scheduled loss and then the late payment alone) and then read, and after it agrees to a higher late fee and to none, the saver's own amount with shares in requests, with more requests than are read, with a settled deposit not collected and with a frozen one, the box while a newer block is read, the other scheduled changes in words, the checks that could not be made and how the box then names a write-down or a loan closing, a scheduled loss while the timelock's newest events do not read, once it is cancelled past the block shown and when only replaced blocks cancelled it, Aave unreadable, with a scheduled loss and with the most a late payment could take, what moved the share value, a late fee paid after debt was let go, a forgiveness repaid in part in the same transaction whose second event the node or an earlier visit's scan lacks, where each reading of the vault's history starts while one is under way, left behind with some of its ranges answered or with none, or followed by a node one block behind, and the 30-day figure with a loss in its window, with only a repayment after one, with the events unread, or with the blocks whose events were read replaced, by ones with a loss or without the one they had.
  It also covers a newer block's outlook that cannot be read, with the loss already known staying in the box, tagged, beside the note.
  `browser-e2e/usdPrimeChain.ts` holds the chain steps the USD Prime specs share.
- `browser-e2e/usdPrimeFailedReads.spec.ts` covers what the page and the Account page's row say while the chain does not answer, each looked at after every change of the page so a note that goes for a moment counts: a vault that never answered, no contract at its address, a wallet moving to an account that cannot be read, on a page that warned of a loss, until the losses are checked again, the figures read per block at that block and the next, and the fee quotes across a new share value.
  `browser-e2e/failedReads.ts` holds the stand-in for a service that stops answering and the watch on the notes, which the DFiUSD and points specs share.
- Accounts are dfi-vaults' devnet roles: anvil #1 the operator, #5 the whitelisted depositor and #7 the screened depositor.

## The ABIs

`pnpm sync:usd-prime-abis` regenerates `src/abi/usdPrimeVault.ts`, `usdPrimeDepositScreener.ts`, `usdPrimeWithdrawalScreener.ts` and `usdPrimeLens.ts` from a built dfi-vaults checkout with `forge inspect`, recording the commit (`USD_PRIME_CONTRACTS_COMMIT` names it for an exported tree that is not a git checkout); `--check` fails when a file is out of date.
Generated from dfi-vaults `afc85975`.

## Deploys and previews

- Cloudflare Workers Builds deploys `wrangler.mainnet.jsonc` from `main` to app.diversifi.tech, and runs `wrangler versions upload` for every other branch, served at `https://<branch>-v1-interface.bravo-labs-admin.workers.dev` behind Cloudflare Access.
- Decided and not built yet: app.diversifi.tech moves to workerd and a deploy script of this repository's own, which replaces Workers Builds' deploys and previews of it.
  Decided in: `docs/decisions/2026-12-26-the-site-moves-from-wrangler-to-workerd.md`.
- `wrangler.mainnet.jsonc` states `"preview_urls": true` and `"workers_dev": false`, the live values, so a deploy cannot change them by default.
