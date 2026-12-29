# Rejected proposals

> **This file owns:** one line per design ruled against, each pointing at the decision record that ruled it out.

Tier-1 anchor: `docs/app.md`.

- An empty Vaults page on a network with no listed vaults: `docs/decisions/2026-12-09-vaults-section-hidden-while-the-list-is-empty.md`.
- A feature flag for the Vaults section separate from the vault list: `docs/decisions/2026-12-09-vaults-section-hidden-while-the-list-is-empty.md`.
- A fresh design of the USD Prime page instead of porting v2-interface's: `docs/decisions/2026-12-09-usd-prime-depositor-page-ported-from-v2.md`.
- Operator, admin, borrower or devnet tools on the public app: `docs/decisions/2026-12-09-usd-prime-depositor-page-ported-from-v2.md`.
  REVERSED for the devnet wallet alone, in devnet builds only: `docs/decisions/2026-12-09-devnet-wallet-in-devnet-builds-only.md`.
- A devnet wallet gate read at run time, which leaves its code in the public bundle: `docs/decisions/2026-12-09-devnet-wallet-in-devnet-builds-only.md`.
- An EIP-6963 announcement for the devnet wallet instead of a wagmi connector: `docs/decisions/2026-12-09-devnet-wallet-in-devnet-builds-only.md`.
- The swap, mint and redeem screen on a network without a reserve manager: `docs/decisions/2026-12-09-app-screen-says-when-dfiusd-is-not-on-the-network.md`.
- A vault activity history scanned from events in the browser: `docs/decisions/2026-12-09-vault-requests-read-from-the-contracts.md`.
- Fetching the local chain's vault list at run time: `docs/decisions/2026-12-09-local-vault-list-fixed-at-build.md`.
- Keeping a top nav for the app's sections: `docs/decisions/2026-12-09-one-app-shell-with-a-section-config.md`.
- v2-interface's layout and look for v1's sections: `docs/decisions/2026-12-09-one-app-shell-with-a-section-config.md`.
- Keeping the old shadcn layouts beside the new frame: `docs/decisions/2026-12-09-one-app-shell-with-a-section-config.md`.
- Routes and menu entries written out separately, each with its own flag: `docs/decisions/2026-12-09-one-app-shell-with-a-section-config.md`.
- The DFiUSD section in the menu on a network without a reserve manager: `docs/decisions/2026-12-09-one-app-shell-with-a-section-config.md`.
- Keeping the not-on-this-network notice on the devnet: `docs/decisions/2026-12-10-dfiusd-section-on-the-devnet-through-the-v2-reserve-manager.md`.
- A devnet basket fixed in the build: `docs/decisions/2026-12-10-dfiusd-section-on-the-devnet-through-the-v2-reserve-manager.md`.
- Minting and redeeming straight at the v2 reserve manager, without the router's limits: `docs/decisions/2026-12-10-dfiusd-section-on-the-devnet-through-the-v2-reserve-manager.md`.
- Swapping through pools found on chain instead of the recorded ones: `docs/decisions/2026-12-10-dfiusd-section-on-the-devnet-through-the-v2-reserve-manager.md`.
- One setting per devnet address instead of the whole deployment record: `docs/decisions/2026-12-10-dfiusd-section-on-the-devnet-through-the-v2-reserve-manager.md`.
- Sending a swap for exactly its quote: `docs/decisions/2026-12-26-swaps-land-up-to-0-05-percent-under-the-quote.md`.
- The router's 1% tolerance on a swap: `docs/decisions/2026-12-26-swaps-land-up-to-0-05-percent-under-the-quote.md`.
- A setting for the swap tolerance: `docs/decisions/2026-12-26-swaps-land-up-to-0-05-percent-under-the-quote.md`.
- Leaving a swap's gas to the wallet: `docs/decisions/2026-12-26-swaps-land-up-to-0-05-percent-under-the-quote.md`.
- A panel of its own for USD Prime's investments pie, or a second rate in the Vault info bar: `docs/decisions/2026-12-10-usd-prime-investments-inside-expand-details.md`.
- A chart library for the investments ring: `docs/decisions/2026-12-10-usd-prime-investments-inside-expand-details.md`.
- Taking the warning before a loss from the lens or an indexer, which leaves a build without them silent: `docs/decisions/2026-12-14-usd-prime-page-warns-savers-before-a-loss.md`.
- A yearly rate with a note beside it when a one-time loss is in its window: `docs/decisions/2026-12-14-usd-prime-page-warns-savers-before-a-loss.md`.
- The account block at the left of the top bar instead of the top of the side menu: `docs/decisions/2026-12-19-account-block-at-the-top-of-the-menu.md`.
- An account total that leaves out a holding that did not read: `docs/decisions/2026-12-19-account-block-at-the-top-of-the-menu.md`.
- Points shown as 0 where no indexer serves them: `docs/decisions/2026-12-19-account-block-at-the-top-of-the-menu.md`.
- Lifetime deposited, withdrawn and earned on the Account page: `docs/decisions/2026-12-19-account-block-at-the-top-of-the-menu.md`.
- An account total that leaves out the basket's coins in the wallet: `docs/decisions/2026-12-19-account-block-at-the-top-of-the-menu.md`.
- Keeping the logo at the top of the menu above the account block: `docs/decisions/2026-12-19-account-block-at-the-top-of-the-menu.md`.
  REVERSED: `docs/decisions/2026-12-20-logo-at-the-top-left-of-the-menu.md`.
- The logo in the top bar on a wide screen, alone or beside the menu's: `docs/decisions/2026-12-20-logo-at-the-top-left-of-the-menu.md`.
- A phone's top bar without the logo's mark: `docs/decisions/2026-12-20-logo-at-the-top-left-of-the-menu.md`.
- A scheduled loss quoted with no condition, or worked out after the repayment a closing normally carries: `docs/decisions/2026-12-14-usd-prime-page-warns-savers-before-a-loss.md`.
- A warning for a called loan still inside its notice period: `docs/decisions/2026-12-14-usd-prime-page-warns-savers-before-a-loss.md`.
- The devnet chain's Tailscale address in the app, with anvil listening on every address: `docs/decisions/2026-12-18-devnet-chain-reached-through-the-site.md`.
- Keeping `/vaults` as the not-found page: `docs/decisions/2026-12-18-vaults-address-opens-the-menu-vault.md`.
- Forwarding the devnet chain to every peer that reaches the site: `docs/decisions/2026-12-18-devnet-chain-reached-through-the-site.md`.
- Serving the devnet site on the Tailscale address alone: `docs/decisions/2026-12-18-devnet-chain-reached-through-the-site.md`.
- Substack's embedded sign-up form on the DFiUSD page: `docs/decisions/2026-12-18-dfiusd-page-says-v1-is-winding-down.md`.
- Posting the v1 notice's email straight to Substack's internal sign-up endpoint: `docs/decisions/2026-12-18-dfiusd-page-says-v1-is-winding-down.md`.
- The DFiUSD v1 wind-down notice on a page that runs on the v2 reserve manager: `docs/decisions/2026-12-18-dfiusd-page-says-v1-is-winding-down.md`.
- Blacking out the DFiUSD swap screen's connect wallet button on v1: `docs/decisions/2026-12-18-dfiusd-page-says-v1-is-winding-down.md`.
- Hiding buying and minting on v1 rather than turning them off with a line saying why: `docs/decisions/2026-12-18-dfiusd-page-says-v1-is-winding-down.md`.
- USD Prime's one-month settlement time set as 30 days in the vault list rather than said by the page: `docs/decisions/2026-12-18-usd-prime-settles-in-one-month-with-level-request-forms.md`.
- USD Prime's settlement time read from the vault's `TYPICAL_SETTLEMENT_SECONDS`: `docs/decisions/2026-12-18-usd-prime-settles-in-one-month-with-level-request-forms.md`.
- USD Prime's one month shown even where the vault list sets its own estimate: `docs/decisions/2026-12-18-usd-prime-settles-in-one-month-with-level-request-forms.md`.
- Changing USD Prime's on-chain settlement time to one month, by an upgrade for it alone or with the vault's next one: `docs/decisions/2026-12-26-usd-prime-contract-keeps-one-day-on-purpose.md`.
- A new USD Prime lens that answers one month while the vault states one day: `docs/decisions/2026-12-26-usd-prime-contract-keeps-one-day-on-purpose.md`.
- A fixed height, or an empty row in the deposit form, to level USD Prime's two request forms: `docs/decisions/2026-12-18-usd-prime-settles-in-one-month-with-level-request-forms.md`.
- Only the buttons, not the notes, at the foot of USD Prime's request forms: `docs/decisions/2026-12-18-usd-prime-settles-in-one-month-with-level-request-forms.md`.
- Keeping the hosted devnet's chain with USD Prime alone, and the DFiUSD notice on its site: `docs/decisions/2026-12-19-hosted-devnet-chain-holds-the-diversifi-world.md`.
- Deploying DiversiFi's v2 contracts fresh onto the hosted devnet's USD Prime chain: `docs/decisions/2026-12-19-hosted-devnet-chain-holds-the-diversifi-world.md`.
- A second hosted devnet chain with the DiversiFi world on another port: `docs/decisions/2026-12-19-hosted-devnet-chain-holds-the-diversifi-world.md`.
- Passing the DiversiFi world's records to the hosted site whether or not its chain holds the world: `docs/decisions/2026-12-19-hosted-devnet-chain-holds-the-diversifi-world.md`.
- A chain of the hosted devnet site's own beside the USD Prime devnet's: `docs/decisions/2026-12-20-hosted-devnet-site-reads-the-usd-prime-devnets-chain.md`.
- Building the hosted devnet's chain again at each start instead of keeping a saved one: `docs/decisions/2026-12-20-hosted-devnet-site-reads-the-usd-prime-devnets-chain.md`.
- Test coins for only the accounts the devnet wallet names: `docs/decisions/2026-12-20-hosted-devnet-site-reads-the-usd-prime-devnets-chain.md`.
- An audits item in a token's, vault's or savings fund's description: `docs/decisions/2026-12-20-no-audits-tag-on-tokens-and-vaults.md`.
- Opening the devnet wallet on an account the saved world already funds: `docs/decisions/2026-12-20-hosted-devnet-site-reads-the-usd-prime-devnets-chain.md`.
- Leaving out of the account's holdings only what is worth exactly zero, so a fraction of a cent has a row reading $0.00: `docs/decisions/2026-12-20-account-holdings-greatest-first-without-zeros.md`.
- Leaving out of the account's holdings one that has not read: `docs/decisions/2026-12-20-account-holdings-greatest-first-without-zeros.md`.
- Waiting to list USD Prime on mainnet until its deposits open: `docs/decisions/2026-12-21-usd-prime-listed-on-mainnet.md`.
- Pricing the account's coins with DefiLlama's prices, or from Uniswap pools: `docs/decisions/2026-12-26-account-total-counts-coins-chainlink-prices.md`.
- Counting every coin a wallet service finds, unasked airdrops included: `docs/decisions/2026-12-26-account-total-counts-coins-chainlink-prices.md`.
- Counting receipt coins of deposits in lending apps without the debt beside them: `docs/decisions/2026-12-26-account-total-counts-coins-chainlink-prices.md`.
- Only shrinking the percentages under the backing bar, with the labels left at their segments' left ends: `docs/decisions/2026-12-26-backing-bar-labels-in-one-size-under-each-segment.md`.
- Labels smaller than 11px under the backing bar on a phone: `docs/decisions/2026-12-26-backing-bar-labels-in-one-size-under-each-segment.md`.
- USD Prime's request forms showing the vault's own figures, with a word about the screening fee, before a wallet connects: `docs/decisions/2026-12-26-usd-prime-forms-count-the-screening-fee-before-a-wallet-connects.md`.
- USD Prime's request forms with no figures until a wallet connects: `docs/decisions/2026-12-26-usd-prime-forms-count-the-screening-fee-before-a-wallet-connects.md`.
