# The USD Prime withdrawal form says what can be paid today

Status: superseded in part by `2026-12-18-usd-prime-settles-in-one-month-with-level-request-forms.md`: the page now gives DiversiFi's one-month settlement time, so the usual wait is no longer left unshown.
Decided by Stephen on 2026-12-13, approving a plan of interface changes drawn from a role-play of the vault's savers, borrowers, operator and admin.
For savers taking money out, that plan asked for four things.
The withdrawal form says what is available now, less what is already queued ahead, with an info icon saying it is today's figure and not a promise.
A larger request is offered as one press that splits it into two, beside "Request it whole".
Each waiting request shows its value in USDC and what it waits for.
Your deposits counts shares in a withdrawal request instead of reading 0.00.
His standing rule for this interface applies: text stays minimal, and an explanation sits behind a small info icon.
The rule behind the figure, the split's margin and the exact words were chosen by the implementing agent, open to his review.
On review, Stephen chose that each request of a split keeps its own max fee, with their total shown, and that the split's margin stays as described below even where it leaves no split to offer.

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
  It reads "At least" while it is only a floor: Aave's own cash cannot be read, so the lens counts it as nothing, or the screened route counts requests waiting to be checked whole, their screening fees too, which never reach the vault's queue.
  It reads `-` when the lens does not answer, and the line is not drawn without the vault's own lens.
  Its info icon says what it counts, that it is today's figure and not a promise, and that withdrawals are paid whole and in order, so a larger request waits until the vault has the cash for all of it; over a floor, that a larger request may still be paid.
- **More than is available.**
  When the shares a request would queue (less the screening fee's shares) are worth more than that, the figure turns amber and one line says: "More than is available now. Whole, it waits until the vault has the cash."
  Over a floor, the request may still fit, so the line says instead: "May be more than is available now. Whole, it would then wait until the vault has the cash."
- **The split.**
  Beside it, a primary button offers "Split: X now, Y later" and the usual button becomes a secondary "Request it whole".
  X and Y are each part's expected USDC after its fees, in whole USDC rounded down, as the plan's sketch drew them; the field and the expected-received line keep two decimals.
  The first part is the shares that Available now, less 0.5% of today's cash, would buy, plus the screening fee's shares for a screened wallet.
  It is capped so the second part keeps the vault's minimum, and no split is offered when either part would be under the minimum, does not quote, is quoted above its own most-accepted fee, or would be refused as worth no more than its fees.
  That fee rule is the one the contract taking the request applies, the same as for a request sent whole: the withdrawal screener weighs its own fee and the vault's fee on all the shares, before its fee is taken from them, so it refuses a few small requests the vault alone would take.
  One press sends, for a screened wallet, one approval of exactly the whole amount, then the two requests in order.
  Each part's most-accepted fee is the typed one when it was modified, otherwise twice that part's expected fee.
  The expected fee's info text says what the two are expected to pay in fees together, and each one's max fee and their sum, since a split can pay two flat fees, and two screening fees for a screened wallet.
  Max fees are shown to their last unit wherever they are shown, there, in the form's max fee and on each request's row, since rounding a limit to cents would misstate it.
  If the second request is surely not sent after the first was, as when the wallet declines it, the form says so and puts exactly the second part's shares back in the field, to the last unit, so "Request it whole" sends the rest.
- **A request that may have been sent.**
  A wallet that answers with an error other than a refusal may still have sent the transaction, as when its connection drops after it broadcast; so may one replaced or out of the page's sight.
  The form then says it may have been sent and to check before trying again, and empties the field, whole or split, so the same press cannot send it twice.
  The send and its outcome are kept outside the form, as the other vault pages keep theirs, so leaving the page and coming back finds the buttons still locked while it runs and the outcome still said once it ends; a notice that lands while the page is left says the request was not confirmed rather than that it failed.
  The form takes a send's outcome in the same render that first sees the send end, and a send that succeeded keeps its buttons locked until the field is cleared, so no render offers again the amount just sent.
- **Each waiting request.**
  An open withdrawal's row says what it is worth today ("Worth X USDC today.").
  Every open row says what it waits for: DiversiFi to check it, DiversiFi to settle it, and for a withdrawal whether today's cash covers it or how much more cash it needs, as today's figures say.
  That shortfall is the value of every share ahead of it and its own, less all of today's cash (`liquidNow`), since the shares ahead are already counted; for a request still waiting to be checked it counts the vault's queue too.
  Behind other requests waiting to be checked it is only an upper bound, since their screening fees are counted in it, so the row says it "may need up to" that much, which can be nothing.
  It is left out while it cannot be known: Aave's cash unread, or the vault unable to read its Aave balance.
  A deposit waiting to be checked while deposits are off waits for deposits to reopen first, since the check hands it to the vault's own deposit request, which is refused while deposits are off.
- **Your deposits.**
  On USD Prime's page Your deposits is the worth of the shares the wallet holds plus everything it has in requests (`waitingPosition`), at today's price.
  Beneath it, "In your withdrawal request" (or "requests") when that is all of it, "Includes X in your requests" when shares are held too, and "In your requests" otherwise.
  It starts with "At least" when the wallet has more requests of some kind than the page reads.
  It also starts with "At least" while the wallet is frozen with settled requests to claim, because the vault then reads what they pay as nothing, and the line beneath says it leaves out what is ready to claim.
- **Unchanged.**
  The contracts are unchanged: every request is paid whole and in order, and the split is two ordinary requests.
  The usual wait between a request and its settlement is not shown yet; it needs a record of past settlements that the page does not have.

## Reasoning

Settlement pays withdrawals only from cash the vault holds and what it can pull from Aave at that moment, so money lent to borrowers is not available, and `liquidNow`, not `liquidAssets`, is the figure that matters.
Requests are paid in the order they joined the queue, so every share already waiting, the wallet's own earlier requests included, is paid before a new one.
A request's gross value, before fees, is what settlement takes from the vault's cash, because the vault's fee is paid out in USDC too, so the figure and the shortfall compare gross values.

A withdrawal that is one unit short of the cash waits whole, and so does everything behind it.
The share price can rise between today and settlement, as interest builds on the loans, so the shares queued ahead and the first part are then worth more while the cash beside them grows less, and a first part sized exactly to today's figure could miss.
The performance fee is not one of those moves: the vault's conversions already count the fee earned so far, and taking it at settlement moves no price.
The 0.5% margin keeps it under today's figure by more than those moves usually are, at a small cost to how much the first part can be.
It is taken from all of today's cash rather than from what is left after the queue, so a long queue can leave no split to offer; that was kept on review.

The split button names whole numbers because it is a choice between two amounts, not a statement of either; the exact amounts stay on the form, at two decimals as everywhere else.

A figure that may be low is called a floor rather than shown as exact, and a shortfall that may be high is one a request "may need up to", so the page never tells a saver a request waits when it may not.
Every shortfall is today's estimate, as Available now is, not a promise: repaid loans, settled deposits and other withdrawals change it before settlement.
The screening fees of requests waiting to be checked are left in rather than estimated away, because a request there may also be handed back whole or turned down.

Telling a saver "nothing was sent" about a transaction their wallet may have broadcast invites them to send it again, and a withdrawal sent twice queues twice the shares; saying it may have been sent costs one look at the request list.

Paying part of a request now and the rest later would need a contract change; two ordinary requests give the saver the same outcome with the contracts as they are.

Plain version: the form now says how much the vault could pay you today if you asked now, after everyone already waiting is paid.
If you ask for more than that, it offers to send two requests instead: one sized a little under today's figure, so it should be paid at the next settlement if the cash stays as it is today, and one for the rest, which waits for more cash.
When today's figure leaves too little room for that, it offers no split, and you can still send the whole request.
Each waiting request says what it is worth and what it is waiting for, and the money you asked to take out still shows under Your deposits.
When a figure could be too low or too high, the page says "at least" or "may need up to" instead of pretending it is exact, and says a request may still be paid when it may.
Every one of these figures is today's guess, which can change before the request is paid.
If the page cannot tell whether your wallet sent a request, it says so and empties the box, so you do not send it twice by mistake, and it still says so if you leave the page and come back.
