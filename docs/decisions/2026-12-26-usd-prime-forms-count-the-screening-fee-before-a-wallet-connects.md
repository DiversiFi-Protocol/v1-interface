# USD Prime's request forms count the screening fee before a wallet connects

Status: decided.
Chosen by the implementing agent on 2026-12-26, open to Stephen's review.
What had to change was given: with no wallet connected, the forms' minimum and expected fee must not look lower than what a new saver, who is not on the approved list, will be asked for.
How to get there was left open.
Two of Stephen's standing rules for this interface shaped it: public information shows without a connected wallet, and forms keep their text minimal, with explanations behind an info icon.

## Question

A wallet on DiversiFi's approved list requests straight at the vault.
Every other wallet's request is checked first, for a flat screening fee.
Before a wallet connects, the page cannot know which of the two a visitor is.
Both request forms then showed the approved list's figures, so the minimum and the fee rose as soon as a new saver connected.
Which figures should a visitor with no wallet see?

## Decision

- With no wallet connected, both request forms show what a request that is checked first costs: the minimum, the expected fee, the max fee and the amount expected back all count the screening fee.
- Both info pop-ups that name that fee, the title's and the expected fee's, then add "Wallets on DiversiFi's approved list pay no screening fee."
- Connecting a wallet that is not on the approved list changes none of these figures for the same amount.
  Connecting one that is on it takes the screening fee off.

## Reasoning

A new saver is not on the approved list, so these are the figures that visitor will meet.
A visitor who is on the list sees the figures fall when they connect, which misleads nobody into expecting a lower cost than the real one.
Nothing about sending a request changes, since a request can be sent only from a connected wallet, whose route is read from the contracts.
The withdrawal form's Available now line already treated a visitor with no wallet as one whose request is checked first, so the whole form now follows one rule.

## Alternatives considered

- The vault's own figures with a word about the screening fee beside them: the figures would still look lower than what a new saver is asked for, and the form would carry another sentence.
- No figures until a wallet connects: it hides public information behind a wallet.

## Consequences

A visitor whose wallet is on the approved list sees a slightly higher minimum and fee until they connect it, and the info pop-ups say why.

Plain version: before you connect a wallet, the page now shows the cost a new saver pays, with the checking fee counted.
If your wallet is one DiversiFi has already approved, the cost goes down when you connect it.
