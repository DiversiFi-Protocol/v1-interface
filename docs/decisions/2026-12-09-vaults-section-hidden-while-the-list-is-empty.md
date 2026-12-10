# The Vaults section is hidden while its network's list is empty

Status: decided.
Decided by Stephen, 2026-12-09, in the brief for the USD Prime depositor page in v1-interface.

## Question

USD Prime is not deployed on mainnet yet, and staging and production both point at mainnet.
What should a build for a network with no listed vaults show?

## Decision

When a network's vault list is empty, the Vaults section does not exist: no nav entry in any layout and no route.
Listing the first vault turns it on, with no other change.

## Reasoning

Merging the section before launch must never put an empty Vaults page in front of users.
Deciding it from the list itself means the launch is one config entry, not a feature flag that can drift from the list.

## Alternatives considered

- An empty Vaults page saying there are no vaults yet, as v2-interface shows: rejected, because it advertises a section with nothing in it on the production app.
- A separate feature flag: rejected, because the list already says whether there is anything to show.

## Consequences

`VAULTS_SECTION_SHOWN` in `src/constants/vaults.ts` gates the routes in `src/App.tsx` and the nav entries in `AppChrome`, `AppSidebar` and `Navbar`.
The browser test `vaultsHidden.emptyList.spec.ts` holds the app to it.

Plain version: if there are no vaults for the network, the app has no Vaults link and no Vaults page; adding the first vault makes them appear.
