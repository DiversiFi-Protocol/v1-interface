# The USD Prime withdrawal form says what can be paid today

Status: decided.
Decided by Stephen on 2026-12-13, approving a plan of interface changes drawn from a role-play of the vault's savers, borrowers, operator and admin.
For savers taking money out, that plan asked for four things.
The withdrawal form says what is available now, less what is already queued ahead, with an info icon saying it is today's figure and not a promise.
A larger request is offered as one press that splits it into two, beside "Request it whole".
Each waiting request shows its value in USDC and what it waits for.
Your deposits counts shares in a withdrawal request instead of reading 0.00.
His standing rule for this interface applies: text stays minimal, and an explanation sits behind a small info icon.
The rule behind the figure, the split's margin and the exact words were chosen by the implementing agent, open to his review.

## Question

A saver who asks to withdraw more than the vault can pay today gets a request that waits whole, and nothing on the page says how much could be paid, why it waits or what it is worth.
Once the request is sent, Your deposits reads 0.00, as if the money were gone.
What does the page show, and offer, so the saver can decide?

## Decision

- **Available now.**
  The withdrawal form shows what the vault could pay out today: the lens's `pool().liquidity.liquidNow` (the vault's idle USDC plus what Aave would hand back now), less the value of every share already waiting to be paid.
  For a wallet on the approved list that is the vault's whole redemption queue (`redeemSharesAhead` with no limit).
  For a screened wallet, or with no wallet connected, it is also every share waiting at the withdrawal screener (`sharesAhead` with no limit), since those are checked and queued before a new screened request.
  Shares are valued at today's price (`convertToAssets` of their sum).
  It reads 0.00 while the vault cannot read its Aave balance, because the vault then settles nothing.
  It reads "At least" while Aave's own cash cannot be read, because the lens then counts it as nothing.
  It reads `-` when the lens does not answer, and the line is not drawn without the vault's own lens.
  Its info icon says what it counts, that it is today's figure and not a promise, and that withdrawals are paid whole and in order.
- **More than is available.**
  When the shares a request would queue (less the screening fee's shares) are worth more than that, the figure turns amber and one line says: "More than is available now. Whole, it waits until the vault has the cash."
- **The split.**
  Beside it, a primary button offers "Split: X now, Y later" and the usual button becomes a secondary "Request it whole".
  X and Y are each part's expected USDC after its fees, in whole USDC rounded down, as the plan's sketch drew them; the field and the expected-received line keep two decimals.
  The first part is the shares that Available now, less 0.5% of today's cash, would buy, plus the screening fee's shares for a screened wallet.
  It is capped so the second part keeps the vault's minimum, and no split is offered when either part would be under the minimum, does not quote, or is quoted above its own most-accepted fee.
  One press sends, for a screened wallet, one approval of exactly the whole amount, then the two requests in order.
  Each part's most-accepted fee is the typed one when it was modified, otherwise twice that part's expected fee.
  If the second request is not sent after the first was, the form says so and puts exactly the second part's shares back in the field, to the last unit, so "Request it whole" sends the rest.
- **Each waiting request.**
  An open withdrawal's row says what it is worth today ("Worth X USDC today.").
  Every open row says what it waits for: DiversiFi to check it, DiversiFi to settle it, and for a withdrawal whether today's cash covers it or how much more cash it needs.
  That shortfall is the value of every share ahead of it and its own, less the cash available now; for a request still waiting to be checked it counts the vault's queue too, and the screening fees of the requests ahead make it err high.
  It is left out while it cannot be known: Aave's cash unread, or the vault unable to read its Aave balance.
  A deposit waiting to be checked while deposits are off waits for deposits to reopen first, since the check hands it to the vault's own deposit request, which is refused while deposits are off.
- **Your deposits.**
  On USD Prime's page Your deposits is the worth of the shares the wallet holds plus everything it has in requests (`waitingPosition`), at today's price.
  Beneath it, "In your withdrawal request" (or "requests") when that is all of it, "Includes X in your requests" when shares are held too, and "In your requests" otherwise.
  It starts with "At least" when the wallet has more requests of some kind than the page reads.
- **Unchanged.**
  The contracts are unchanged: every request is paid whole and in order, and the split is two ordinary requests.
  The usual wait between a request and its settlement is not shown yet; it needs a record of past settlements that the page does not have.

## Reasoning

Settlement pays withdrawals only from cash the vault holds and what it can pull from Aave at that moment, so money lent to borrowers is not available, and `liquidNow`, not `liquidAssets`, is the figure that matters.
Requests are paid in the order they joined the queue, so every share already waiting, the wallet's own earlier requests included, is paid before a new one.
A request's gross value, before fees, is what settlement takes from the vault's cash, because the vault's fee is paid out in USDC too, so the figure and the shortfall compare gross values.

A withdrawal that is one unit short of the cash waits whole, and so does everything behind it.
The share price can rise between today and settlement, and settlement takes the performance fee first, so a first part sized exactly to today's figure could miss.
The 0.5% margin keeps it under today's figure by more than those moves usually are, at a small cost to how much the first part can be.

The split button names whole numbers because it is a choice between two amounts, not a statement of either; the exact amounts stay on the form, at two decimals as everywhere else.

Paying part of a request now and the rest later would need a contract change; two ordinary requests give the saver the same outcome with the contracts as they are.

Plain version: the form now says how much the vault could pay you today if you asked now, after everyone already waiting is paid.
If you ask for more than that, it offers to send two requests instead: one small enough to be paid at the next settlement, and one for the rest, which waits for more cash.
Each waiting request says what it is worth and what it is waiting for, and the money you asked to take out still shows under Your deposits.
