# USD Prime's request forms keep what was typed when a wallet connects

Status: superseded in part by `2026-12-29-usd-prime-details-say-how-requests-are-handled-before-a-wallet-connects.md`: the route text in Expand details no longer says it is being read, since it now holds for a visitor with no wallet too and stays as it is.
Chosen by the implementing agent on 2026-12-28, open to Stephen's review.
What had to change was given: an amount typed in a USD Prime request form before a wallet connects must still be there once it has connected.
What a different wallet should find in the forms was left open.

## Question

The request forms can be filled in before a wallet connects, and show what such a request costs.
Connecting a wallet took both forms off the page while that wallet was read, and they came back empty.
A visitor had to type again what they had just worked out.
What should the forms hold once a wallet connects, and once another one does?

## Decision

- What was typed with no wallet connected stays in both forms when a wallet connects, whichever wallet it is, together with a max fee the visitor set.
  It then belongs to that wallet, so moving on to another account empties the forms.
- It also stays when that wallet had an earlier send that failed or finished.
  That send is forgotten, as typing over it does while the wallet is connected.
- While that wallet is read, the forms stay on the page, say "Reading this wallet's balance." and send nothing.
  "Your requests" and the route text in Expand details say they are being read, rather than asking for a wallet that is already connected.
  The same holds while that wallet cannot be read, until a read of it answers.
- What was typed with a wallet connected belongs to that wallet, and another wallet starts with empty forms.
  The same wallet still finds it after disconnecting and coming back, as long as the page had its figures without a wallet to show in between.
- A send of the connecting wallet that is still running takes the field and locks it, whatever was typed.
  One that failed, or that finished while the wallet was away, takes the field only when no amount was typed with no wallet connected.

## Reasoning

Figures read with no wallet connected hold nothing that belongs to a wallet, so they can stand in for the new wallet's until its own are read.
Nothing can be sent in between, because every step of a request is built from the connected wallet's own balance, route and approvals.
Once those are read, the kept amount is checked against them like any typed amount, so one above the balance is refused in words.
An amount typed with no wallet connected is newer than what that wallet sent before, so it is what the visitor wants to ask for now.
A send still running is different: its amount stands in the field so that nothing else goes out from the form before it ends.
An amount typed with a wallet was weighed against that wallet's balance, and may be all of it, so another wallet should not find it ready to send.
Another wallet mostly started with empty forms already, but one the page had read earlier in the same visit found the amount still there.

## Alternatives considered

- Keeping what was typed for every wallet, a change of wallet included: one wallet's amount, or its whole balance picked with Max, would stand ready to send from another.
- Clearing the forms whenever the connected wallet changes, a first connection included: it is what visitors met, and it loses their typing.
- Letting a finished send of the connecting wallet take the field back from an amount typed since: a request the visitor had declined would stand ready to send in place of the one they had just worked out.

## Consequences

The forms remember which wallet an amount was typed with.
A page that is reloaded still starts with empty forms.
The figures read with no wallet stand in only where nothing said from them is about one wallet.
The warning of a loss names the saver's own amount, so it is worked out again from the new wallet's figures instead.

Plain version: you can type an amount first and connect your wallet after, and the amount is still there.
If you change to a different wallet, the boxes start empty, so you never send an amount you meant for another wallet.
