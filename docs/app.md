# The DiversiFi app (v1-interface)

This is the global reference document: the summary tier, written to be read end to end.
Each section ends with a "Detail:" line naming the file in `docs/reference/` that carries its exact rules, and a "Decided in:" line naming the records in `docs/decisions/` that hold the reasoning.
Only the parts documented in this structure so far are covered here; `AGENTS.md` describes the stack and the conventions of the rest.

Plain version: this is the main explanation of the app.
Each part says which detail file to open next, and which file explains why it was built that way.

## What the app is

The app served at app.diversifi.tech: swap, mint and redeem DFiUSD against the reserve, and, on a network that lists any, the Vaults section.
It is a React app on Vite, served by a Cloudflare Worker that tells each page whether its visitor may transact from where they are ("The country check").
An account signs the current terms before its first transaction, and a service on DiversiFi's own computer checks each signature and saves it in Cloudflare's online storage.

Plain version: this is the website where people trade DFiUSD and put money into vaults.

## How the app is served

app.diversifi.tech and testnet.diversifi.tech are each one Cloudflare Worker, a small program that carries the built app's files and answers every request.
The browser tests visit that same Worker in `workerd`, the program Cloudflare runs, and a short script of this repository's own uploads it.
Cloudflare's build service runs that script when `main` changes on GitHub, so a push to `main` goes live; other branches go nowhere.
Cloudflare's settings still have to be switched to the script, and until then a push deploys nothing.

Plain version: the website is one small package, tested as it is and sent to Cloudflare as it is.

Detail: `docs/reference/serving.md`.
Decided in: `docs/decisions/2026-12-28-the-worker-carries-the-sites-files.md`, `docs/decisions/2026-12-26-the-site-moves-from-wrangler-to-workerd.md`.

## The country check

Anyone can open and read app.diversifi.tech.
A visitor from one of the jurisdictions the General Terms prohibit sees a banner above every page, "you are accessing this app from an unauthorized jurisdiction", and cannot transact: every button that sends is off, and nothing reaches their wallet.
The Worker knows where the visitor is and says so on each page; the app only follows that answer, and asks for it again before every request to the wallet, so a page left open while its visitor travels is stopped too.
A page that was not told cannot transact either, so a deploy that went past the Worker would show itself instead of turning the check off unseen.
The Sepolia site has the check turned off, and a local chain has none.
This check is about where the visitor is; a connected wallet under sanctions is disconnected by the app wherever its owner is.

Plain version: people in some places may not use the app to move money.
They can still open it and look around, with a strip at the top that says so, and every button that moves money is off.

Detail: `docs/reference/country-check.md`, "What the Worker says", "What the app does with it" and "What it cannot do".
Decided in: `docs/decisions/2026-12-27-unauthorized-jurisdictions-view-under-a-banner.md`.

## Accepting the terms before transacting

On app.diversifi.tech and testnet.diversifi.tech an account can send nothing, token approvals, withdrawals and claims included, until it has signed the current terms.
Every page is readable without a wallet or a signature; the question comes when a button that sends is pressed.
The account signs one free text message naming the version of the terms, the account and a fingerprint of the exact text of the General Terms and each product's terms.
For USD Prime deposits, that same message is the depositor's statement of eligibility, not independent proof of identity or eligibility.
DiversiFi's signed-terms service checks the signature and saves it in Cloudflare R2, and the browser remembers a confirmed one, so an account that signed is not asked again for that version.
Any change to those words is a new version, which every account signs before its next transaction, and a build fails when the words changed and no version was recorded.
Before each send, approvals included, the app asks its own site which version is current, so a tab left open across a change sends nothing until it is reloaded.
When neither the browser nor the service can say that the account signed, nothing is sent and the app says so.
Every wallet is asked the same way; a shared wallet collects its owners' signatures itself.
All of this sits in the one place the app takes a wallet from, where a wallet the screening oracle flagged is refused first and a visitor from an unauthorized jurisdiction next, so neither is asked to sign; a lint rule bans every other way to a wallet that can send.
The local test chain has no check.

Plain version: before you do anything with money in the app, you sign a free message that you accept the terms, once.
For USD Prime you also say you qualify, and you may be asked to show proof in your case.
If the terms change, you sign again.
If the app cannot find out whether you signed, it sends nothing and tells you.

Detail: `docs/reference/terms-acceptance.md`; the USD Prime eligibility wording is in `docs/reference/shell.md`, "Routes".
Decided in: `docs/decisions/2026-12-26-accounts-sign-the-terms-before-they-transact.md`.

## The app shell and its sections

Every page renders in one frame in the diversifi.tech design: a side menu with DiversiFi's logo in the top left corner, the wallet's account block under it and then the app's sections, a top bar with the network and the wallet button, and a footer with the terms and DiversiFi's links.
On a wide screen the menu sits beside the page; below 1024px it folds into a drawer behind a menu button.
The sections are one list in one config; each entry says whether the network has anything for it, and a section without is neither in the menu nor routed, so the app never shows an empty section and a new section (v2's Savings, Claims or a portfolio) is one more entry.
The menu groups them under headings, in order: diversified tokens, diversified savings and vaults; a heading with nothing on the network is not drawn.
Today there are two: DFiUSD (swap, mint and redeem DFiUSD, also the start page) under diversified tokens, and USD Prime (the Vaults section) under vaults.
The terms pages stand alone, outside the frame.
The terms pages are the General Terms, the USD Prime Vault terms with their schedule, a privacy notice, and the DFiUSD Terms and Mint User Agreement; the footer links all five.

On every page, a note that something did not load stays up until it loads, rather than going away each time the app tries again.

The account block shows the connected wallet's short address, what it holds in DiversiFi in dollars and its points, and opens the Account page; without a wallet it offers to connect one.
The total counts only DiversiFi's own products: the wallet's DFiUSD and its position in each listed vault, shares waiting in a withdrawal request included.
Nothing else in the wallet is counted, the coins behind DFiUSD included, so the figure moves only when the wallet's DiversiFi holdings do and needs no price from outside; an info icon beside it says what it counts.
Until every part has read it is a dash, so a partial sum is never shown as the whole, and where a vault position has no dollar price or is only partly known it reads "at least".
The Account page, at `/account` and no section, shows the wallet with a link to the block explorer, the total and how it splits, from the greatest holding to the least and without what is worth nothing, the points, and each vault position with its shares and waiting requests, all read live from the chain and the indexer.
Points come from DiversiFi's indexer, which keeps the points ledger; the mainnet build reads the live one, and a build without one shows a dash for them, never zero.

Plain version: every page has the same menu down the side, the same wallet button at the top and the same small print at the bottom.
In the top left corner is the DiversiFi logo, and under it is your account, with how much you have in DiversiFi and your points; pressing it opens a page with more about your account.
The menu only lists the parts of the app that have something to show on this network, under a few headings.
When something does not load, the page says so until it does.

Detail: `docs/reference/shell.md`, "The section config", "Routes", "The shell", "When a read fails" and "The account block and the Account page".
Decided in: `docs/decisions/2026-12-09-one-app-shell-with-a-section-config.md`, `docs/decisions/2026-12-10-dfiusd-section-on-the-devnet-through-the-v2-reserve-manager.md`, `docs/decisions/2026-12-19-account-block-at-the-top-of-the-menu.md`, `docs/decisions/2026-12-20-footer-without-the-risk-note.md`, `docs/decisions/2026-12-20-account-holdings-greatest-first-without-zeros.md`, `docs/decisions/2026-12-20-logo-at-the-top-left-of-the-menu.md`, `docs/decisions/2026-12-20-my-account-capitalized-without-settings.md`, `docs/decisions/2026-12-23-new-terms-published-without-savings-and-dfiusd.md`, `docs/decisions/2026-12-27-account-total-counts-only-diversifi-products.md`.

## The DFiUSD section

Swap one coin for DFiUSD or back through Uniswap, or mint and redeem DFiUSD against the whole basket.
A swap still goes through when the pool moves slightly after its quote, and its review says the least it will pay.
A swap that does not go through can be tried again once a new quote and its least show, and a confirmed one shows the amount that arrived.
A v2 mint or redemption that does not go through can likewise be tried again once the new amount of each coin shows, because its limits are taken from those amounts.
Ethereum and Sepolia read the v1 BackingPool, with the basket fixed in the build.
The local chain reads DiversiFi's v2 contracts from the devnet's deployment record, passed in when the app is built: the reserve manager, whose basket the app reads while it runs, the mint-burn router, through which mint and redeem go with a limit per coin and a deadline, and the recorded Uniswap v4 pools, through which swaps go directly or in two hops.
Under the screen the section shows the reserve: totals, assets against their targets and composition on every network, and on the v2 reserve manager also what savings funds have drawn, surplus, a trust strip, scheduled governance changes, protocol activity and who runs DFiUSD.
Where the page runs on the v1 BackingPool, a notice above the screen says DFiUSD v1 is winding down and offers updates on the v2 release, through a sign-up form for DiversiFi's Substack and a link to its X account, and buying and minting are off with a line saying DFiUSD v1 is being deprecated, while selling and redeeming stay open; a page on the v2 reserve manager has neither the notice nor the line, and buys and mints.
The backing panel beside the screen says LIVE, with the time of its latest read, only while the reserve's figures have been read, and says when they could not be.
A wallet's balance on the screen is likewise a number only once it has been read, and a dash when it could not be.
A network with no reserve manager has no DFiUSD section.

Plain version: this is the page for getting or giving back DFiUSD.
On the test network the app learns the DFiUSD contracts from the file that recorded them and asks the contract which coins back DFiUSD.
Below that it shows how much backs DFiUSD and who can change the rules.
When the app cannot read what backs DFiUSD, it says so instead of showing numbers, and a balance it cannot read is a dash instead of zero.
On the real website the top of the page says the first version of DFiUSD is winding down, and lets people sign up to hear about the next one.
There, people can no longer buy or mint DFiUSD, and can still sell or redeem it.
Before a swap is confirmed, the page shows the smallest amount it can pay out.
If a swap fails, the page looks up the new price before you can try again.
If a mint or redemption fails on the test network, it looks up the new amounts first in the same way.

Detail: `docs/reference/dfiusd.md`, including "The wallet's balances", "The backing panel", "Swaps", "The v1 wind-down notice", "Buying and minting off on v1" and "The reserve figures".
Decided in: `docs/decisions/2026-12-10-dfiusd-section-on-the-devnet-through-the-v2-reserve-manager.md`, `docs/decisions/2026-12-18-dfiusd-page-says-v1-is-winding-down.md`, `docs/decisions/2026-12-20-no-audits-tag-on-tokens-and-vaults.md`, `docs/decisions/2026-12-26-swaps-land-up-to-0-05-percent-under-the-quote.md`, `docs/decisions/2026-12-28-trying-a-swap-again-takes-a-new-quote.md`, `docs/decisions/2026-12-31-trying-a-mint-or-redemption-again-takes-new-amounts.md`.

## The Vaults section

A section of vault products beside DFiUSD, each read from the chain and listed by a per-network config of reviewed entries.
It has four kinds: `usd-prime` (the USD Prime Vault from dfi-vaults), `erc4626` (deposit and withdraw at once), `erc7540` (request, then claim) and `queued-withdrawal` (deposit at once, withdraw through a queue, as stRAIL does).
Each kind has one adapter, so a new kind is one more adapter, never code for one vault.
The section exists only on a network whose list is not empty: with an empty list there is no entry in the side menu and no route, so the app never shows an empty Vaults page.
There is no page listing every vault: the side menu's entry, USD Prime, opens the USD Prime vault's own page, and so does `/vaults`.
Mainnet lists the USD Prime Vault deployed there, at the addresses of dfi-vaults' mainnet deployment record; Sepolia lists nothing yet; the local chain reads its list from the build's environment.

Plain version: pages for vaults you can put money in; the menu links straight to USD Prime.
It only appears once at least one vault is listed for the network the app runs on, and the real website lists the USD Prime Vault on Ethereum.

Detail: `docs/reference/vaults.md`, "The vault list", "Routes and navigation" and "The other vault kinds".
Decided in: `docs/decisions/2026-12-10-other-vault-kinds-ported-from-v2.md`, `docs/decisions/2026-12-09-vaults-section-hidden-while-the-list-is-empty.md`, `docs/decisions/2026-12-09-local-vault-list-fixed-at-build.md`, `docs/decisions/2026-12-18-vaults-address-opens-the-menu-vault.md`, `docs/decisions/2026-12-21-usd-prime-listed-on-mainnet.md`.

## The USD Prime depositor page

The vault's page carries the depositor side of the USD Prime Vault, ported from v2-interface's reviewed page with the same rules and checks: the position and vault figures read from the chain at one block, the vault and share token addresses beneath the title, one Vault info bar with the vault's figures, its fees behind an Expand details button, deposit and withdrawal requests right below that bar, each showing the minimum and the expected fee on one line and the expected amount received below it, with the fee's info pop-up holding the max fee (twice the expected fee) and a Modify button and the forms' other explanations behind an info icon beside each title, cancel where the contracts allow it, the waiting and frozen states, and the claims.
A whitelisted wallet requests at the core vault; every other wallet goes through the deposit or withdrawal screening contract, and the page first checks on chain that each screener's `core()` is this vault and that the vault whitelists it.
Before a wallet connects, the request forms show what a screened request costs, the withdrawal steps the route it takes, and Expand details both, since a new saver's wallet is not whitelisted.
What a visitor types there stays when a wallet connects, unless a send of that wallet is still running; an amount typed with one wallet is never offered to another.
The wallet's requests are listed from the contracts' own per-wallet request lists, so the page needs no indexer; there is no vault-wide activity history.
The vault's lens, a separate read-only contract, gives the share value, quotes a deposit's fee and says what is ahead of a request in the vault's queues.
A list that names no lens of this vault gets a page that cannot send a deposit request, and takes the share value from the vault instead.
The withdrawal form says what the vault could pay out today after every withdrawal already waiting, and offers to split a larger request into one sized to today's figure and one for the rest; each waiting request says what it is worth and what it waits for, with today's cash shortfall as an estimate, and Your deposits counts shares in requests.
Where the vault list names the vault's lens, the bar's rate is the projected rate: what today's investments would earn over a year after the performance fee, with late borrowers at 0%, marked partial while Aave's balance or rate cannot be read.
Behind Expand details sit the investments: one pie of the cash, Aave v3 and each borrower, with what each holds and earns and the figures behind the chosen slice, and what a share earned over the last 30 days.
Where the build names DiversiFi's indexer, it serves that 30-day rate and what each borrower has been lent, has repaid, has had written down and has earned the vault; without one the rate is measured from the chain.
The page warns a saver before a loss: while a write-down waits in the admin's timelock or a borrower's repayment is late, a box above the figures gives the date, and what the share value and the saver's own holding would lose if no more is repaid, read from the vault and the timelock without the lens.
The other admin changes waiting there are listed behind one line, and Expand details lists what moved the share value before: losses, repayments after a loss, and forgiveness, which moves nothing.
A window with a one-time loss in it is given as a plain change, never as a yearly rate, and a check that could not be made is said rather than left out.
There are no operator, admin or borrower controls and no devnet tools beyond the devnet wallet below.

Plain version: you ask to put money in or take it out, the page shows what it will cost and the most you agreed to pay, and you collect what you are owed once DiversiFi has processed the request.
Where the list names the lens, the rate shown is an estimate from where the money is lent today; otherwise it is measured from what one share has already earned.
The withdrawal form says how much could be paid out today, and money you asked to take out still shows as yours until it is paid.
Opening the details shows a chart of where the vault's money is and what each part pays.
If a loss is coming or a borrower is late, the page says so at the top, with the date and what it would cost you.

Detail: `docs/reference/vaults.md`, "The USD Prime page", "Warnings and past losses", "The investments pie" and "Requests and their history".
Decided in: `docs/decisions/2026-12-09-usd-prime-depositor-page-ported-from-v2.md`, `docs/decisions/2026-12-09-vault-requests-read-from-the-contracts.md`, `docs/decisions/2026-12-10-usd-prime-investments-inside-expand-details.md`, `docs/decisions/2026-12-13-usd-prime-withdrawal-form-says-what-can-be-paid-today.md`, `docs/decisions/2026-12-14-usd-prime-page-warns-savers-before-a-loss.md`, `docs/decisions/2026-12-18-usd-prime-settles-in-one-month-with-level-request-forms.md`, `docs/decisions/2026-12-26-usd-prime-forms-count-the-screening-fee-before-a-wallet-connects.md`, `docs/decisions/2026-12-28-usd-prime-forms-keep-what-was-typed-when-a-wallet-connects.md`, `docs/decisions/2026-12-28-usd-prime-withdrawal-steps-show-the-check-before-a-wallet-connects.md`, `docs/decisions/2026-12-29-usd-prime-details-say-how-requests-are-handled-before-a-wallet-connects.md`.

## The devnet build

A build for the local chain (31337) can be served to a phone or a laptop with no wallet extension, on any address that device reaches, such as the Tailscale address.
Served that way, the page reaches the chain through the site's own address, where the dev server forwards it to the chain on this computer, so the device never needs to reach the chain itself; it forwards only for this computer and Tailscale devices, since the chain signs as its test accounts for whoever asks.
With `VITE_DEVNET_WALLET=true` it offers a devnet wallet, ported from v2-interface: it holds no key, forwards signing to anvil's unlocked default accounts, refuses everything unless the RPC answers chain 31337, and a menu at the foot of the side menu picks the account by its role.
The gate is fixed when the app is built, so a mainnet or Sepolia build never offers it and its bundle holds none of its code.
A local build given the devnet's deployment record shows the DFiUSD section like any network; one without the record has no reserve manager, so the start page says DFiUSD is not on this network and points to the vaults instead.
The chain a devnet is served on holds a saved DiversiFi world, DFiUSD's contracts included, with the USD Prime Vault deployed on it, and the site is given the world's record, so the hosted devnet shows DFiUSD as the Ethereum site does.
Every test account holds test coins there.
The hosted devnet site shares the USD Prime devnet's chain, which is saved to disk and starts again after a restart, so test positions last and the borrower and operator pages show the same vault.

Plain version: on the test network, the app can offer a pretend wallet with test accounts that the test network signs for, so it can be used from a phone.
The real website is built without it.
The test network also holds a saved copy of DiversiFi's contracts, so the test website shows DFiUSD like the real one.
It is saved, so the test deposits made on it are still there after the computer restarts.

Detail: `docs/reference/devnet.md`, "The devnet wallet", "The devnet chain", "Serving a devnet to other devices", "The hosted site", "Plain http" and "A network without a reserve manager".
Decided in: `docs/decisions/2026-12-09-devnet-wallet-in-devnet-builds-only.md`, `docs/decisions/2026-12-09-app-screen-says-when-dfiusd-is-not-on-the-network.md`, `docs/decisions/2026-12-10-dfiusd-section-on-the-devnet-through-the-v2-reserve-manager.md`, `docs/decisions/2026-12-18-devnet-chain-reached-through-the-site.md`, `docs/decisions/2026-12-19-hosted-devnet-chain-holds-the-diversifi-world.md`, `docs/decisions/2026-12-20-hosted-devnet-site-reads-the-usd-prime-devnets-chain.md`.

## Testing

The app is tested end to end in a real browser against a private anvil chain on which dfi-vaults' own deploy and devnet scripts put the real USD Prime contracts, with the operator's side played from the test.
The same chain starts from a saved DiversiFi world, which the tests of the DFiUSD section read.
The country check is tested behind the real Worker with its deployed settings: the production build visited from every unauthorized place, and a build for the test chain on which a connected wallet tries every form from a place where it may transact and one where it may not.
The tests of the signed terms run the real signed-terms service beside it.
There are no unit or integration tests.

Plain version: the tests open the app in a browser and use it like a person would, on a test blockchain of their own.

Detail: `docs/reference/vaults.md`, "Browser end-to-end tests"; the shell's checks are in `docs/reference/shell.md`, "Browser end-to-end tests", the devnet wallet's in `docs/reference/devnet.md`, the country check's in `docs/reference/country-check.md`, "Browser end-to-end tests", and those of the signed terms in `docs/reference/terms-acceptance.md`.

## Dependencies

Dependencies whose version has been audited are pinned exactly and recorded with what was checked.
So far that is `vite`, which serves the app in development and builds what production serves, `postcss`, which processes its styles, `react-router-dom`, which picks the page for an address, and `wagmi`, which connects the app to the visitor's wallet and chain.
So is `workerd`, the program that runs the site's Worker in the browser tests; nothing of it is in the app or in a deploy.
A package that other packages bring in is forced to a checked version when theirs has an advisory with a fix this app can take, whatever its severity.
The pnpm version is named in `package.json` too, because other versions ignore or refuse those forced versions.
The styles keep the older spellings that iPhones from iOS 15.6 need, a version named there as well, so a package upgrade cannot drop them unnoticed.

Plain version: for five packages, one exact checked version is written down.
When a package brings in another one with a known hole that has a fix, the repaired version is used instead.

Detail: `docs/reference/dependencies.md`.
