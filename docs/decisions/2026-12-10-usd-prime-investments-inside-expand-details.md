# USD Prime's investments are one pie inside Expand details

Status: decided.
Decided by Stephen on 2026-12-10, in his words: "Change it to just say projected rate and remove that projected 30 days to new thing. And let's put this whole pie chart in the expand details tab."
The indexer's part is from his brief for the lens: "I guess we can use an indexer to determine like the 30 day rate if anything goes wrong."
The ring shared by every vault and the chain measurement in a build with no indexer were chosen by the implementing agents, open to his review.

## Question

Where does the USD Prime page show where the vault's money is, what each part earns and what a share earned lately?

## Decision

One pie, of the cash, Aave v3 and each borrower, with its legend and the selected slice's figures, inside the Vault info bar's Expand details, with a 30-day rate beside it.
The Vault info bar itself keeps one rate, the projected rate.
The indexer, where a build names one, serves the 30-day rate and each borrower's lifetime figures; a build with none measures the 30-day rate from the chain and lists no lifetime figure.
The ring is one component for any vault's investments, which the DFiUSD composition uses too.

## Reasoning

The bar is what a saver reads before putting money in, so it holds one forward-looking rate; the breakdown is detail a saver asks for.
The lens holds everything the pie needs now, so the pie needs no service; lifetime sums need every past event, which a browser would have to scan from the deploy block on each load.
A second ring drawn for another vault would repeat the first one's arithmetic and keyboard behavior.

## Alternatives considered

- A panel of its own on the page: ruled out by the decision above.
- The 30-day rate in the Vault info bar beside the projected rate: ruled out by the decision above.
- A chart library: the ring is a few circles, and a library would be a new dependency to audit.
- Lifetime figures scanned from events in the browser: slow against a hosted RPC.

## Consequences

Nothing of the pie is read until Expand details opens.
While the lens cannot read Aave, every figure beside the pie is marked partial.
Savings funds' pies draw through the same ring.

Plain version: the chart of where the money is sits behind the "Expand details" button, so the top of the page stays short.
