# The DFiUSD page says DFiUSD v1 is winding down

Status: decided.
Decided by Stephen on 2026-12-18, asking for a notice on the DFiUSD page that DFiUSD v1 is winding down, that the v2 release will be announced, and a way to subscribe for updates: a link to DiversiFi's X account or a mail form that subscribes people to its Substack.
The words, where the notice shows and how the mail form reaches Substack were chosen by the implementing agent within that ask, open to his review.

## Question

What does the DFiUSD page say about v1 winding down, where does it say it, and how does a person subscribe for news of v2?

## Context

The app is about to carry the vaults beside DFiUSD in production, where the DFiUSD page runs on the v1 BackingPool.
DiversiFi's X account is the footer's (`https://x.com/0xDiversiFi`); its Substack is `https://diversifi.substack.com`, whose subscribe page fills its email field from an `email` query parameter.
Interface text is kept short, with explanations behind an info icon.

## Decision

A notice at the top of the DFiUSD page, above the swap screen, reads "DFiUSD v1 is winding down." and "subscribe for updates on the v2 release.", with an email field and a subscribe button, and a "follow on X" link.
The subscribe button opens Substack's own subscribe page in a new tab with the typed email filled in, where the person confirms.
The notice shows only where the page runs on the v1 BackingPool (Ethereum and Sepolia), not where it runs on the v2 reserve manager (the devnet).

## Reasoning

- The notice speaks of v1, so a page running on v2 would be saying something untrue; tied to the reserve the page runs on, it leaves each network as that network moves to v2, with no second change.
- A form that hands the address to Substack's own page keeps the app's design and subscribes nobody on a person's behalf: the address reaches Substack only in the URL of the page the person opens, Substack shows its own terms, the person's own press there subscribes them, and the app loads nothing from Substack until the person asks.

## Alternatives considered

- Substack's embedded sign-up form (an iframe from `/embed`): it subscribes without leaving the page, but draws Substack's white box with the publication's own description and terms text in the middle of the dark page, and loads Substack on every visit to the DFiUSD page.
- Posting the email straight to the endpoint Substack's own form posts to: it subscribes in one press, but that endpoint is Substack's internal one, not a published interface, so a change on Substack's side would break the form without notice.
- Showing the notice on every network: the devnet's DFiUSD page runs on v2.

## Consequences

- A person subscribes in two presses: subscribe on the notice, then Substack's own Subscribe.
- When a network's DFiUSD page moves to the v2 reserve manager, the notice goes from that network by itself.

## Plain version

The DFiUSD page now says at the top that the first version of DFiUSD is being wound down, and offers two ways to hear about the next one: type your email to sign up on DiversiFi's Substack, or follow DiversiFi on X.
Pressing subscribe opens Substack with your email already typed in, and you press Subscribe there.
The test network already runs the next version, so it does not show the notice.
