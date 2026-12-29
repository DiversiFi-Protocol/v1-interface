# A swap lands up to 0.05% under its quote, and says so

Status: decided.
Decided on 2026-12-26 by the implementing agent, while fixing a swap that was sent for exactly its quote, open to Stephen's review.
The size, 0.05%, is not new: the swap form has named it in its code since 2025-09-15, when it was raised from 0.02%, but the code never applied it.
This supersedes one sentence of `2026-12-10-dfiusd-section-on-the-devnet-through-the-v2-reserve-manager.md`, that the minimum output stays the quote.

## Question

How far below its quote may a swap on the DFiUSD page be filled, where does the page say so, and what else can stop a swap when the pool moves first?

## Context

A swap carries a least amount to receive, and Uniswap reverts the whole swap when the pool would pay less.
The form meant to send the quote less 0.05%, but an operator precedence slip (`quote ?? (0n * 9995n) / 10000n`) sent the exact quote.
Any trade in the same direction that landed between the quote and the swap then reverted it, and the person paid the network cost for nothing.
On Ethereum only selling DFiUSD is open, so trades that land close together push the price the same way.

## Decision

A swap is sent with a least of its quote less 0.05% (`SWAP_TOLERANCE_BPS`), rounded down, on every network and in both directions.
The review step has a row, "you receive at least", with exactly that amount rounded down to the cent, and the info icon beside the review title gives the 0.05%.
Until confirm is pressed the row follows the quote; once it is pressed the row stays at the least of the swap being sent, and the wallet requests keep their progress, even while a new quote arrives during the approvals.
Confirm waits while a swap for the newest quote is being prepared, so a swap prepared for an older quote is never sent under a newer row.
The swap is sent with a quarter more gas than its estimate, as mints and redemptions through the router and vault requests are.

## Reasoning

- On the Ethereum pool on 2026-12-26, one earlier sale of 5,000 DFiUSD lowered what a 1,000 DFiUSD sale paid by 0.026%, one of 10,000 by 0.053% and one of 20,000 by 0.105%, so 0.05% covers one earlier sale of about 9,500 DFiUSD.
- The least is also the most a person can lose to someone who trades ahead of them on purpose: 0.05% is $0.50 on $1,000.
- A row on the review step shows the amount a person agrees to; the reason behind it sits in the info icon, because forms carry no explanatory sentences.
- A trade landing first can also make the swap cost more gas than its estimate: on the test chain a two-pool purchase whose least was met still reverted, out of gas, when it was sent with the bare estimate.

## Alternatives considered

- Sending the exact quote: any earlier trade in the same direction reverts the swap.
- The 1% that mints and redemptions through the router allow: someone trading ahead of a swap could take 20 times as much as at 0.05%.
- A setting for the tolerance: one more thing to decide on a form that shows only the figures a person acts on, for pools of dollar coins that move by hundredths of a percent.
- Leaving the gas to the wallet: whether the swap lands would then depend on how much room each wallet adds.

## Consequences

- A person can receive up to 0.05% less than the "you receive" amount, never less than the "you receive at least" amount.
- A larger move before the swap still reverts it, and the person still pays its network cost.

## Plain version

Before, a swap only worked if the price had not dropped at all since the page last checked it.
Now it still works if the price drops by up to 0.05%, which is 50 cents on 1,000 dollars.
The page shows the smallest amount you can get before you press confirm, and you never get less than that.
If the price drops more, the swap does not happen and you keep your coins, but you still pay the network fee.
