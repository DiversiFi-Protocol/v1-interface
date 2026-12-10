# The wallet's vault requests are read from the contracts, with no indexer history

Status: decided.
Decided by the implementing agent on 2026-12-09, where Stephen's brief left the choice open ("leave indexer-backed history out unless it is simple to read from on-chain events; say which you chose"); open to his review.

## Question

v2-interface shows a vault's share-price history and activity table from its history indexer.
v1-interface has no indexer; what history should the vault page show?

## Decision

List the connected wallet's own requests from the contracts' per-wallet request lists (`depositRequestsOf`, `redeemRequestsOf`, each screener's `requestsOf`), the newest 25 of each kind, as v2 already does for its request list.
Show no vault-wide activity table and no share-price chart.

## Reasoning

The request lists and records are views, read at one block, so the list is complete and needs no log scan, no archive node beyond what the rate needs, and no indexer.
A vault-wide activity table from raw events would need a log scan from the deployment block on every page load and its own row wording and checks, which v2 does in its indexer; that is not simple.

## Alternatives considered

- Scanning the vault's and screeners' events in the browser: rejected as not simple and slow against a hosted RPC.
- Adding an indexer to v1: out of scope for this page.

## Consequences

A wallet with more than 25 requests of one kind sees its newest 25 and a note that only the most recent are listed.
Adding history later means an indexer, as in v2.

Plain version: the page lists your own requests by asking the vault directly, which is quick and complete; it does not show everyone's activity, because that would need a separate history service.
