# The USD Prime page says "shares", shows token logos and shows no description box

Status: decided.
Decided by Stephen on 2026-12-12, in his words: "Rename the Other Vaults section on the side menu to just Vaults. And remove the text box under the title."
And: "change the text on the deposit and withdrawal forms to request deposit and request withdrawal. And add the USDC logo. Right next to the USDC symbol on the deposit form and the usd prime share logo right next to where it says shares on the withdrawal form actually remove the asset code and just write shares".
And, of the share logo: "It's basically just the same as the diversify logo except with a P, perfectly centered in the middle instead of the dot."
He asked for these on the devnet app.
Which lines of each form carry a logo, hiding the description box on the devnet only, and leaving the other vault kinds' box in place were chosen by the implementing and reviewing agents, open to his review.
The same wording on the deposit form was the implementing agent's recommendation, which he chose.

## Question

What does the USD Prime page say above its figures, and how do its two request forms name what is typed into them?

## Decision

The side menu's heading over the USD Prime entry is "vaults".
On the devnet the page has no description box.
The forms are titled "Request deposit" and "Request withdrawal".
The withdrawal form counts in "shares", and neither request form names the share token's code: the deposit form's expected line shows the share logo and "shares", and its pop-up and failure lines say "your shares" and "your deposit request".
On each form, the amount's label, the held balance and the minimum show the token's logo before its name: USDC's on the deposit form, the USD Prime share logo (`public/brand/usd-prime-share.svg`, the ring mark with a P in place of its dot) on the withdrawal form.

## Reasoning

The request for the change is the reason; the interface is kept to what a person acts on.

## Alternatives considered

- Removing the description box for every vault kind: the request named the USD Prime page only.
- Removing it on every network: a public listing would then say nothing about how the vault can lose money.

## Consequences

A USD Prime entry's `description` is still required by `parseVaultList`, and a public network's page shows it.

Plain version: the page is shorter, the two boxes you type in say what they do, and each coin has its picture next to it.
