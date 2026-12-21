# The USD Prime page warns savers before a loss

Status: decided.
Decided by Stephen on 2026-12-13, approving a plan of interface changes drawn from a role-play of the vault's savers, borrowers, operator and admin.
For savers facing a loss, that plan asked for four things.
A box at the top of the vault page says when a borrower's repayment is late or a write-down is scheduled in the timelock: the date, the share value before and after, and the saver's own amount in USDC, with the rest behind an info icon.
A short list says what moved the share value: losses, repayments after a loss, and forgiveness.
The 30-day rate is no longer shown as a yearly rate when a one-time loss distorts it; in the role-play a single 12% loss read as "-76.73% a year".
The page shows the other admin changes waiting in the timelock too.
The plan's sketch also shortened the deposits-off notice to one line, and he asked that its words leave launch out.
On 2026-12-14 he chose how a scheduled loss is quoted when a repayment could still reduce it: "Show the loss if no more is repaid".
His standing rule for this interface applies: text stays minimal, and an explanation sits behind a small info icon.
The exact words, what counts as a loss, and how each figure is worked out were chosen by the implementing agent, open to his review.

## Question

A saver learns of a loss only once the share value has dropped, although the admin has to announce a write-down in the timelock first and a late borrower is visible on chain well before that.
What does the page say ahead of a loss, and how does it describe one that has already happened?

## Decision

- **The warning box.**
  It sits in the Vault info bar, above the figures, and only while there is something to warn of.
  A scheduled loss leads: its size as a share of the share value, the first moment it can run, the share value now and after, and what it takes from this saver.
  Past that moment it "can land any time now".
  The headline itself opens with "If no more is repaid", and the condition covers every figure under it: a loan is normally closed in one operation with a last repayment from the borrower's money, and any repayment before then makes the loss smaller too, or leaves none.
  With no scheduled loss, a late borrower does: how many days late, when the payment was due, and, worded as a possibility, what the share value and the saver's holding would be if the late payment never came.
  With both, the box leads with the loss and still says how late the borrower is.
  Its info icon names each borrower and amount, says a scheduled loss can still be cancelled, and says who bears a loss.
- **What counts as a scheduled loss.**
  A `writeDown` that leaves less counted than the vault counts now, or a `closeBorrower` on a loan with something still counted, waiting in the timelock that is the vault's `admin()`.
  Several are taken in the order they can run, so a loan written down and then closed is not counted twice.
  A write-down that would take nothing, because the borrower has paid since, is listed with the other changes instead.
- **What a late payment puts at risk.**
  The unpaid part of the late calls, less what has already been written off that loan, and never more than the loan is counted at.
  Late fees and penalty interest are left out, because the share value never counts them before they are paid.
  Until what was written off has been read, the page gives the most the late payment could take and says so: the share value "no less than", the saver's own amount "up to".
- **The saver's own amount.**
  The shares in the wallet, in its withdrawal requests and in settled deposits not yet collected, since every one of them bears the loss.
  It says "at least", rounded down, when some of the wallet's requests may not have been read, and that the amount can't be worked out when those may be all the wallet has.
  With no wallet connected, or no shares, the box gives no amount.
- **Other scheduled changes.**
  One line says how many are waiting and the first date; its info icon lists each in plain words with its time.
  A call the page has no words for is listed as one it can't read, with the contract it goes to, rather than left out.
- **What moved the share value.**
  Expand details lists the newest losses, repayments of money already booked as lost, and forgiveness, each with its date, its amount and the share value before and after.
  Forgiveness reads "No change".
  A repayment is listed only up to the loss its loan took and that was not let go since; late interest and fees beyond that are earnings, not a loss undone.
  A loan closed is a loss of what was still counted of it, and what was owed beyond that is not called forgiven, because DiversiFi still pursues it off the chain.
- **The 30-day figure.**
  It is a yearly rate only when the window holds no loss and no repayment after one, the share value did not fall, and the page has checked up to the window's last price.
  Otherwise it is the plain change over the window, labelled with the days it was measured over ("30-day change"), and says why it is not a yearly rate.
- **Deposits off.**
  One line, "Deposits are off", or "Deposits are off until then" beneath a scheduled loss, with the reason behind its info icon.
- **When a read fails.**
  The page says it could not check for late loans or scheduled losses, where the box would be, and tries again.
  A write-down or closing it knows of keeps the box and its date while the loans cannot be read, named as what is scheduled rather than as a loss: whether it takes anything depends on what the loan is still counted at.
  While Aave cannot be read, a loss is given in USDC and no share value is worked out.

## Reasoning

A failed check that shows nothing looks the same as no warning, so every failed read says so, and a check still under way is tagged.

What a loss takes from a saver is worked out from the pool, the loans and the wallet together, so all three come from one block: figures of two blocks would give an amount that was never true.

The warning reads the vault and its timelock, not the lens, so a vault listed without a lens still warns its savers.
It reads them apart from the rest of the page, so the forms and balances never wait for a scan of the timelock's history.
The vault's own history is read apart from the warning in turn: the first scan of a long history can take a while, and all it adds is how much of a late payment is written off already.

The vault's `admin()` is a timelock that keeps no list of what waits in it, so its events say what was scheduled, run or cancelled, and it is then asked when each remaining call can run.
That answer is what settles whether a call still waits; the events only keep the question small.

The timelock fixes the earliest moment a change can run, not the moment it does, so the box says a loss lands on a date only as the first day it can, and its info icon says "from".

Compounding is right for interest, which comes every second, and wrong for something that happened once: a year of the role-play's window would repeat its loss twelve times.
A loss at Aave has no event of its own, so a share value that fell is never made into a yearly rate either, even when no event says why.

Forgiveness lowers what the borrower owes and never what the vault counts, so it cannot move the share value.
It is listed because a saver who reads that debt was forgiven would otherwise wonder what it cost them.

What is written off a loan comes from the vault's events rather than from the difference between what is owed and what is counted.
That difference also holds late fees, the vault charges each at the terms in force when the payment went late, and those terms can have been replaced since, so it cannot be split into the two without the events anyway.

A block that was read once and may have been replaced since counts as unread for the 30-day figure: a loss in its replacement would otherwise pass as checked.

This keeps only the events that book, undo or let go of a loss, with the scan's progress kept in the browser, and does not bring back the vault-wide activity table that `docs/decisions/2026-12-09-vault-requests-read-from-the-contracts.md` ruled out.

## Alternatives considered

- Taking the warning from the lens or an indexer: ruled out, because a build without either would show no warning and give no sign of it.
- Leaving the yearly rate and adding a note beside it: ruled out, because the number is what people read and it is wrong.
- Leaving forgiveness out of the list because it moves nothing: ruled out, because the plan asks for it and "No change" answers the question it raises.
- Giving the whole loss of a scheduled closing with no condition: ruled out by Stephen's choice, since a repayment made first can leave the saver losing far less than the page said.
- Working out the loss left after the repayment that a closing normally carries with it: ruled out by Stephen's choice, since the stated condition needs no second calculation that has to keep up with how closings are run.
- Showing the box for a called loan still inside its notice period: ruled out, because nothing is late yet, and the investments list already gives the deadline.

## Consequences

The page reads the timelock's and the vault's events from the block each was deployed in, in pieces, and keeps its progress in the browser.
On a node that no longer holds old state the scan starts from the first block.
A loss at Aave, or one taken when the vault leaves it, is not in the list of moves.
A new admin function on the vault needs a sentence in `usdPrimeChangeWords.ts`; until it has one, it is listed as a change the page can't read.

Plain version: before money is lost, the page now tells you when, how much the share value would drop if nobody pays more back first, and how much of that is yours.
If a borrower has not paid on time, it tells you that too, and what would happen if they never paid.
It lists the times money was lost, came back, or was let go, and it no longer turns one bad day into a frightening yearly number.
If it cannot check, it says it could not check.
