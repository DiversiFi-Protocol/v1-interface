# The other vault kinds are ported from v2-interface

Date: 2026-12-10.

## Decision

The Vaults section lists the main app's other vault kinds beside `usd-prime`: `erc4626`, `erc7540` and `queued-withdrawal`.
Each has one adapter and one actions component, ported from v2-interface with the same behavior, rules, words and test ids, drawn in the v1 design.
The `usd-prime` adapter and its forms are left as they were.

## Reasoning

The ask was for the new interface to include everything the main app has.
Porting reviewed behavior keeps the two apps telling a holder the same thing about the same vault.

## What this leaves out

v1 has no history indexer, so v2's share-price history and vault activity table are not ported.
v1's local vault list is fixed when the app is built or served, where v2 reads a list while running.
