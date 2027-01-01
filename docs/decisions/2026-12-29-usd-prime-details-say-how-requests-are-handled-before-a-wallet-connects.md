# USD Prime's Expand details says how requests are handled before a wallet connects

Status: decided.
Chosen by the implementing agent on 2026-12-29, open to Stephen's review.
What had to change was given: with no wallet connected, Expand details must say how a new saver's requests are handled and what the check costs, instead of asking for a wallet.
Stephen's standing rule that public information shows without a connected wallet is behind it.
The words were left open.

## Question

The last paragraph of Expand details says how a wallet's requests are handled: DiversiFi checks them first, for a screening fee, and they can be cancelled until that check.
With no wallet connected it said only to connect one, though every figure in it is public and the page had already read them.
The paragraph speaks of "this wallet", which a visitor with none does not have.
What should it say to them, and while the page is still reading a wallet that has just connected?

## Decision

- With no wallet connected, the paragraph says that DiversiFi checks every request from a wallet that is not on its approved list, with the same fees, smallest amounts and last moment to cancel as a connected one reads.
- It stays while a wallet that has just connected is read.
  Then it says "this wallet" for one that is not on the approved list, and goes for one that is on it.
- The smallest checked deposit and withdrawal are rounded up to the cent, as the request forms' minimums are.

## Reasoning

The request forms and the withdrawal steps already describe a request that is checked first to a visitor with no wallet, so the whole page now follows one rule.
Naming the wallets the check applies to keeps the sentence true for every visitor, whichever wallet they hold, and needs no sentence more.
For the same reason it can stay while a wallet is read, so the text below it does not jump up and back down.
A smallest amount rounded down can be a cent under what the contracts accept, and a visitor with no wallet would read it beside the form's own minimum, a cent higher.

## Alternatives considered

- "DiversiFi checks every request", followed by the request forms' sentence about wallets on the approved list: its first sentence is untrue for those wallets, and the paragraph grows.
- Saying that a wallet which has just connected is being read, as `docs/decisions/2026-12-28-usd-prime-forms-keep-what-was-typed-when-a-wallet-connects.md` chose while the paragraph still asked for a wallet: the figures would vanish for a moment and come back the same.
- Only the check and the fees, without the smallest amounts and the last moment to cancel: a visitor would read less than the same person does a moment later, connected, though nothing more is known then.

## Consequences

A visitor whose wallet is on the approved list reads about a check their requests skip, until they connect it; the sentence says which wallets it is about.

Plain version: before you connect a wallet, the details now tell you how a request works for someone new.
DiversiFi checks it first, keeps a small fee for that, and you can change your mind until the check.
If DiversiFi has already approved your wallet, that text goes away once you connect it.
