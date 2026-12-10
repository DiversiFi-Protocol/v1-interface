# The local chain's vault list is fixed when the app is built

Status: decided.
Decided by the implementing agent on 2026-12-09, while porting the Vaults section; open to Stephen's review.

## Question

v2-interface fetches the local chain's vault list from its dev server while the app runs.
How should v1 read the local chain's list?

## Decision

From `VITE_LOCAL_VAULTS`, the list as JSON in the shared shape, read when the app is built or served, like every other address in the app.

## Reasoning

The Vaults section must be shown or hidden before the first render (`docs/decisions/2026-12-09-vaults-section-hidden-while-the-list-is-empty.md`); a list fetched at run time would make the nav entry and the routes appear late.
v1 has no dev-server endpoint for the list, and its addresses are already fixed per build.

## Alternatives considered

- Fetching the list at run time as v2 does: rejected for the reason above; a list written after the app started needs a restart of the dev server instead.

## Consequences

`scripts/usd-prime-e2e-chain.sh` writes the list into `.env.e2e.local`; a hand-run devnet sets the variable the same way.

Plain version: on a test blockchain, the app learns which vaults exist when it starts, so it knows right away whether to show the Vaults link.
