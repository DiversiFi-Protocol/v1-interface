# USD Prime is listed on Ethereum mainnet

Status: decided.
Decided by the project owner on 2026-12-21: release USD Prime on Ethereum mainnet by pointing the site's USD Prime pages at the vault deployed there, so app.diversifi.tech shows them.
The description's words were chosen by the project owner on 2026-12-22, in review, in place of the implementing agent's.
Leaving out a link and a settlement estimate was chosen by the implementing agent, open to the owner's review.

## Question

The USD Prime Vault was deployed on Ethereum mainnet on 2026-12-18, and the site's USD Prime pages were already in the mainnet build, hidden while mainnet's vault list was empty.
What does mainnet's list name, and where do its addresses come from?

## Decision

Mainnet's list in `src/constants/vaults.ts` has one entry, the USD Prime Vault, of kind `usd-prime`.
Its vault, deposit screening contract, withdrawal screening contract and lens are the `core`, `depositScreener`, `withdrawalScreener` and `lens` of dfi-vaults' mainnet deployment record, `deployments/usd-prime-1.json`, copied as they are.
Its description, in the project owner's words, says what the vault invests in: "USD Prime lends USDC to real-world borrowers curated by DiversiFi and keeps the rest in Aave v3."
The entry names no `link` and no `estimatedReadySeconds`.
Sepolia's list stays empty.

## Reasoning

The owner asked for the release, and listing the vault is all the site needs: the list hides the section while it is empty (`docs/decisions/2026-12-09-vaults-section-hidden-while-the-list-is-empty.md`), so one entry shows the menu's USD Prime entry, its page and `/vaults`.
The deployment record is the one place dfi-vaults keeps the deployed addresses, checked against the chain by its verifier, so the entry copies it rather than any other list.
The description box stays on public networks, as `docs/decisions/2026-12-12-usd-prime-page-says-shares-with-logos-and-shows-no-description.md` keeps it.
The owner chose its words; they say what the vault invests in, and no longer how it can lose money, which the implementing agent's draft also said.
Its facts are dfi-vaults' own: in its `docs/usd-prime-vault.md`, "What the vault is" and "The liquid venue" say the vault lends USDC to real-world borrowers under off-chain agreements and keeps what no borrower has drawn in Aave v3.
No page about the vault is published yet, so there is no link to give.
Without a settlement estimate the page says one month (`docs/decisions/2026-12-18-usd-prime-settles-in-one-month-with-level-request-forms.md`).

## Alternatives considered

- Waiting to list the vault until its deposits open: rejected, because the owner asked for the release now, and the page already says while deposits are off, with withdrawal requests still open.
- Hiding the description box on mainnet as on the devnet: not taken, as the 2026-12-12 record keeps it on public networks.
- The implementing agent's two sentences, which also said that a borrower that does not repay, or a loss at Aave, lowers the share value: replaced by the owner's words in review.

## Consequences

app.diversifi.tech shows USD Prime in the side menu, the vault's page at its address and at `/vaults`, and counts each wallet's position in it in the account block and on the Account page.
A new mainnet deployment of the vault means a new entry here, from its own record.
While deposits stay off, the page's deposits-off note keeps its present words, whose tip gives writing a loss into the share value as the reason; the owner chose in review to leave rewording it to later work.

Plain version: the real website now lists the USD Prime Vault that lives on Ethereum, using the addresses written down when the vault was deployed, with one short sentence under its title, in the project owner's words, saying what it does with the money.
