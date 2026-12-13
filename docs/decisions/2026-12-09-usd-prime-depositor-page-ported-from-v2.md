# The USD Prime depositor page is ported from v2-interface

Status: decided; leaving out v2's devnet wallet is narrowed by `2026-12-09-devnet-wallet-in-devnet-builds-only.md`, which brings it over for devnet builds only; keeping the same words is superseded in part by `2026-12-12-usd-prime-page-says-shares-with-logos-and-shows-no-description.md`.
Decided by Stephen, 2026-12-09, in the brief for the USD Prime depositor page in v1-interface.

## Question

How should v1-interface, the app at app.diversifi.tech, offer the USD Prime Vault to depositors?

## Decision

Port v2-interface's reviewed USD Prime page (merged in its PR #124) with the same behavior, rules and words, depositor side only, drawn in v1's current design.
Leave out every operator, admin and borrower control and v2's devnet wallet picker and devnet tools.
Keep v2's per-kind adapter shape and its on-chain check that each screening contract's `core()` is this vault and is whitelisted by it.

## Reasoning

The v2 page has been reviewed and tested against the contracts; carrying it over keeps that work and avoids a second, diverging reading of the same contracts.
The operator works from its own tools, so the public app carries only what a depositor does.

## Alternatives considered

- A fresh design for v1: rejected, because it would repeat the review of rules that are already settled.
- Including operator or devnet tools: rejected; they do not belong on the public app.

## Consequences

The v1 code mirrors v2's files one for one where it can (`docs/reference/vaults.md`, "The USD Prime page"), so a fix in one can be carried to the other.
Infrastructure v1 lacks (v2's transaction-flow store, its shared failure wording) is reduced to what the page uses.

Plain version: the page that lets people put money into USD Prime is copied from the other app, where it was already checked, and only the parts for ordinary depositors come over.
