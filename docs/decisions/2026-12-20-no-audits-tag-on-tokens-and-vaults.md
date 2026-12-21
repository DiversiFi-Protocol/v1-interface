# Token and vault descriptions carry no audits tag

Status: decided.
Decided by Stephen, 2026-12-20: remove the audits tag on the descriptions of tokens and vaults.

## Question

The DFiUSD page's trust strip ended with an "audits" item: "Not audited yet; Nethermind, August 2025 covered the first version of DFiUSD's reserve manager and token."
Should a token's or a vault's description say which outside audits cover it?

## Decision

No.
The trust strip shows the price, minting and burning, and no token's or vault's page has an audits item, on any network.
A page added later for another token, vault or savings fund carries none either.

## Reasoning

- Stephen asked for it to go.
  He gave no further reason.

## Alternatives considered

None were weighed; the tag was removed as asked.

## Consequences

- The DFiUSD page no longer says that the v2 contracts have not been audited.
- The list of published audits the item was worded from (`src/constants/audits.ts`) is removed, since nothing else read it.
- The footer's "audit" link stays on every page in the shell and opens the published report, which covers the first version of DFiUSD's contracts.
  It is a link among the documents, not part of a description.

Plain version: the pages about tokens and vaults no longer say anything about audits.
The audit report itself can still be opened from the bottom of every page.
