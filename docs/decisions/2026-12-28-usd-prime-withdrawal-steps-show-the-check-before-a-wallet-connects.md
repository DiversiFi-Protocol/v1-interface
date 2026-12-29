# USD Prime's withdrawal steps show the check before a wallet connects

Status: decided.
Chosen by the implementing agent on 2026-12-28, open to Stephen's review.
What had to change was given: with no wallet connected, the steps must describe the route a new saver's request takes, which is checked first, for a screening fee, and can be cancelled only until that check.
Whether to say more beside them was left open.

## Question

How a withdrawal works draws the steps of the wallet's own route.
With no wallet connected it drew the approved list's route: shares waiting in the vault's queue, no fee named, and a request that can be cancelled until it is settled.
A new saver is not on that list, so all three were wrong for them, and the request forms above already counted the screening fee.
What should a visitor with no wallet read there?

## Decision

- With no wallet connected, the steps, their chips and Cancelling are those of a request that is checked first.
- No sentence about the approved list is added to them.
- Connecting a wallet that is not on the approved list changes no word of the section while it has no withdrawal of its own.
  Connecting one that is on it shows its direct route.

## Reasoning

This is the rule the request forms already follow (`docs/decisions/2026-12-26-usd-prime-forms-count-the-screening-fee-before-a-wallet-connects.md`), so the page now describes one route to a visitor with no wallet.
A visitor learns of the fee, and of the last moment to cancel, before asking.
A visitor whose wallet is on the approved list expects a check and a fee that connecting then removes, which costs them nothing.
The request forms' info pop-ups, above the steps, already say that wallets on the approved list pay no screening fee.

## Alternatives considered

- Both routes side by side until a wallet connects: twice the text in a section meant to be read at a glance, and most visitors take only one of them.
- A sentence in the steps about wallets on the approved list: it repeats what the forms' info pop-ups say, on a page kept to few words.

## Consequences

A visitor whose wallet is on the approved list reads about a check their requests skip, until they connect it.

Plain version: before you connect a wallet, the page now explains a withdrawal the way it works for someone new.
DiversiFi checks your request first and keeps a small fee for that, and you can change your mind only until the check.
If DiversiFi has already approved your wallet, the page shows your shorter way once you connect it.
