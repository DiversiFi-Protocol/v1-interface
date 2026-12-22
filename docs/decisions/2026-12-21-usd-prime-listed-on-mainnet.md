# USD Prime is listed on Ethereum mainnet

Status: decided.
Decided by the project owner on 2026-12-21: release USD Prime on Ethereum mainnet by pointing the site's USD Prime pages at the vault deployed there, so app.diversifi.tech shows them.
The description's words, and leaving out a link and a settlement estimate, were chosen by the implementing agent, open to the owner's review.

## Question

The USD Prime Vault was deployed on Ethereum mainnet on 2026-12-18, and the site's USD Prime pages were already in the mainnet build, hidden while mainnet's vault list was empty.
What does mainnet's list name, and where do its addresses come from?

## Decision

Mainnet's list in `src/constants/vaults.ts` has one entry, the USD Prime Vault, of kind `usd-prime`.
Its vault, deposit screening contract, withdrawal screening contract and lens are the `core`, `depositScreener`, `withdrawalScreener` and `lens` of dfi-vaults' mainnet deployment record, `deployments/usd-prime-1.json`, copied as they are.
Its description says what the vault invests in and how it can lose money, in two sentences: it lends USDC to real-world borrowers chosen by DiversiFi and keeps the rest in Aave v3, and a borrower that does not repay, or a loss at Aave, lowers the share value.
The entry names no `link` and no `estimatedReadySeconds`.
Sepolia's list stays empty.

## Reasoning

The owner asked for the release, and listing the vault is all the site needs: the list hides the section while it is empty (`docs/decisions/2026-12-09-vaults-section-hidden-while-the-list-is-empty.md`), so one entry shows the menu's USD Prime entry, its page and `/vaults`.
The deployment record is the one place dfi-vaults keeps the deployed addresses, checked against the chain by its verifier, so the entry copies it rather than any other list.
The description follows `docs/decisions/2026-12-12-usd-prime-page-says-shares-with-logos-and-shows-no-description.md`, which keeps the box on public networks so a public listing says how the vault can lose money; it is kept to two sentences, as the app keeps its text short.
Its facts are dfi-vaults' own: in its `docs/usd-prime-vault.md`, "What the vault is" and "The liquid venue" say the vault lends USDC to real-world borrowers under off-chain agreements and keeps what no borrower has drawn in Aave v3, and "Booking a loss" says a borrower that does not pay is written down, which lowers the share price for every holder.
No page about the vault is published yet, so there is no link to give.
Without a settlement estimate the page says one month (`docs/decisions/2026-12-18-usd-prime-settles-in-one-month-with-level-request-forms.md`).

## Alternatives considered

- Waiting to list the vault until its deposits open: rejected, because the owner asked for the release now, and the page already says while deposits are off, with withdrawal requests still open.
- Hiding the description box on mainnet as on the devnet: not taken, as the 2026-12-12 record keeps it on public networks.

## Consequences

app.diversifi.tech shows USD Prime in the side menu, the vault's page at its address and at `/vaults`, and counts each wallet's position in it in the account block and on the Account page.
A new mainnet deployment of the vault means a new entry here, from its own record.

Plain version: the real website now lists the USD Prime Vault that lives on Ethereum, using the addresses written down when the vault was deployed, with two short sentences under its title saying what it does with the money and how savers could lose some.
