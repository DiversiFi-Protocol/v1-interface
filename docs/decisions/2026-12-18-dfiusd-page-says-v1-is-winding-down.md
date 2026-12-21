# The DFiUSD page says DFiUSD v1 is winding down

Status: decided.
Decided by Stephen on 2026-12-18, asking for a notice on the DFiUSD page that DFiUSD v1 is winding down, that the v2 release will be announced, and a way to subscribe for updates: a link to DiversiFi's X account or a mail form that subscribes people to its Substack.
The same day Stephen asked for buying and minting DFiUSD v1 to be turned off, with a notice there that DFiUSD v1 is being deprecated, in place of an earlier ask that day to black out the swap screen's connect wallet button.
The words, where the notice and the deprecation line show, and how the mail form reaches Substack were chosen by the implementing agent within those asks, open to Stephen's review.

## Question

What does the DFiUSD page say about v1 winding down, where does it say it, how does a person subscribe for news of v2, and which of the swap screen's four directions stay open?

## Context

The app is about to carry the vaults beside DFiUSD in production, where the DFiUSD page runs on the v1 BackingPool.
DiversiFi's X account is the footer's (`https://x.com/0xDiversiFi`); its Substack is `https://diversifi.substack.com`, whose subscribe page fills its email field from an `email` query parameter.
Interface text is kept short, with explanations behind an info icon.

## Decision

A notice at the top of the DFiUSD page, above the swap screen, reads "DFiUSD v1 is winding down." and "subscribe for updates on the v2 release.", with an email field and a subscribe button, and a "follow on X" link.
The subscribe button opens Substack's own subscribe page in a new tab with the typed email filled in, where the person confirms.
On the swap screen, buying DFiUSD (paying a coin for it in a swap) and minting it are off: the amount field, its balance and max buttons and the coin to pay with are disabled, the pay box is faded, and the review button stays off.
Above that review button a line reads "DFiUSD v1 is being deprecated.", with an info icon saying buying and minting are off and that DFiUSD can still be sold or redeemed.
Selling DFiUSD and redeeming it stay as they were, and the screen opens on them.
The notice, the deprecation line and buying and minting being off apply only where the page runs on the v1 BackingPool (Ethereum and Sepolia), not where it runs on the v2 reserve manager (the devnet).

## Reasoning

- The notice speaks of v1, so a page running on v2 would be saying something untrue; tied to the reserve the page runs on, it leaves each network as that network moves to v2, with no second change.
- Turning off only the directions that put money into v1 stops new money going in, while holders can still connect, sell and redeem what they hold.
- Opening the screen on selling and redeeming shows a holder the directions that work first; the deprecation line shows as soon as someone turns to buying or minting.
- A form that hands the address to Substack's own page keeps the app's design and subscribes nobody on a person's behalf: the address reaches Substack only in the URL of the page the person opens, Substack shows its own terms, the person's own press there subscribes them, and the app loads nothing from Substack until the person asks.

## Alternatives considered

- Substack's embedded sign-up form (an iframe from `/embed`): it subscribes without leaving the page, but draws Substack's white box with the publication's own description and terms text in the middle of the dark page, and loads Substack on every visit to the DFiUSD page.
- Posting the email straight to the endpoint Substack's own form posts to: it subscribes in one press, but that endpoint is Substack's internal one, not a published interface, so a change on Substack's side would break the form without notice.
- Showing the notice on every network: the devnet's DFiUSD page runs on v2.
- Blacking out the swap screen's connect wallet button: Stephen asked for it, then chose to turn off buying and minting instead, which leaves connecting open so holders can still leave.
- Hiding buying and minting altogether: the screen would have no place to say why they are gone.

## Consequences

- A person subscribes in two presses: subscribe on the notice, then Substack's own Subscribe.
- Nobody can buy or mint DFiUSD v1 from this app; selling and redeeming still work.
- When a network's DFiUSD page moves to the v2 reserve manager, the notice and the deprecation line go from that network, and buying and minting come back there, by themselves.

## Plain version

The DFiUSD page now says at the top that the first version of DFiUSD is being wound down, and offers two ways to hear about the next one: type your email to sign up on DiversiFi's Substack, or follow DiversiFi on X.
Pressing subscribe opens Substack with your email already typed in, and you press Subscribe there.
On the real website you can no longer buy or mint DFiUSD; those two choices are greyed out with a line saying the first version is being retired, and selling or redeeming DFiUSD still works.
The test network already runs the next version, so it shows no notice and lets you buy and mint.
