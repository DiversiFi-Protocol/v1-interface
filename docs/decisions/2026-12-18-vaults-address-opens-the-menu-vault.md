# `/vaults` opens the vault page the side menu opens

Status: decided.
Decided by the agent fixing the hosted devnet, 2026-12-18, after Stephen reported that the hosted devnet's USD Prime Vault pages did not load: the link he had been given was `/vaults`.

## Question

The page that listed every vault at `/vaults` was removed on 2026-12-10, when the side menu's USD Prime entry started opening the USD Prime vault's own page, and `/vaults` became the not-found page.
What should someone who opens `/vaults` see?

## Decision

Where the Vaults section is shown, `/vaults` opens the page the side menu's entry opens (`MENU_VAULT`: USD Prime's, or the first listed vault's where USD Prime is not listed), replacing itself in the history (`OpenMenuVault`).
Where the section is not shown, `/vaults` is still the not-found page.
No page lists every vault.

## Reasoning

`/vaults` is the address people guess and the one links are written with; it was handed out for the hosted devnet and showed a 404.
Opening the same page as the menu's entry keeps one way into the section and brings back no list page.
Replacing the history entry means going back returns to the page before, not to an address that moves on again.

## Alternatives considered

- Keeping `/vaults` as the not-found page: rejected, because a link to the section's natural address then reads as a broken site.
- Bringing back a page listing every vault: not proposed; the list was removed on purpose and nothing here asks for it.

## Consequences

The Vaults section owns `/vaults` as one of its routes, so the menu marks the section current there for the moment before the page moves on.

Plain version: typing or clicking the plain vaults address now opens the USD Prime Vault page, the same page the menu opens, instead of a "page not found" message.
