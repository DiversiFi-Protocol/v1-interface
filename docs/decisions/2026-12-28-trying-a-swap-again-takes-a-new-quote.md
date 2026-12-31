# Trying a swap again takes a new quote, and the confirmed page shows what arrived

Status: decided; what it says about a mint and a redemption on the v2 reserve manager is superseded by `2026-12-31-trying-a-mint-or-redemption-again-takes-new-amounts.md`.
Decided on 2026-12-28 by the implementing agent, while fixing a "try again" that sent the failed swap once more, open to Stephen's review.
This adds to `2026-12-26-swaps-land-up-to-0-05-percent-under-the-quote.md`, which set the least a swap accepts.

## Question

What does "try again" send after a swap did not go through, what does the page show before it, and which amount does the confirmed page state?

## Context

"try again" sent the same prepared swap again, with the least taken from the quote before confirm.
When the swap had failed because the pool had moved past that least, the second one failed the same way, and the person paid a second network cost.
The confirmed page showed the quote as the amount received, up to 0.05% more than what arrived.

## Decision

- When the swap itself stops, reverted or declined in the wallet, the page drops its quote and its prepared steps and reads both again.
  The review step stays open, its amounts show "…" until the new quote arrives, and "try again" is off until the new least shows.
  One press then sends the swap at that least.
- The new steps are read from the chain, so approvals that already went through are not asked for again.
- An approval that stops, a mint and a redemption still resume where they stopped.
- After any step stops, the wallet is asked for nothing more until the person presses "try again".
- The confirmed page states what the swap's receipt says the wallet was sent, rounded down to the cent.
- A swap the person cancels or replaces in the wallet before it is mined is not confirmed.
- When the wallet's answer is lost, the page says the swap may have been sent and to check the wallet, as the vault forms do, instead of saying it did not go through.

## Reasoning

- The app keeps the quotes and steps it read for a few minutes, also when the person leaves the page.
  When a swap stops, `dropQuotesAndSteps` empties all of them and drops the answers still on their way, so nothing read before a swap stopped is shown or sent after it, also after leaving the page and coming back.
- The step that sends the swap does this itself, so it also happens when the person left the page while the swap was waiting.
- Wallets warn about a swap that would fail, and the person declines it there, so a declined swap needs a new quote as much as a reverted one.
- A mint or redemption tried again keeps the terms the person first reviewed.
  On the v2 reserve manager each coin stays within 1% of the amount first reviewed, and on v1 there is no limit.
- The swap is followed with the wait the vault forms and the v2 router use (`waitForTransactionConfirmation`).
  The wait it used before took a cancellation, an empty transfer mined in the swap's place, for the swap.
- A swap sent again with an old least was often refused when the first one had landed after all, because the first had moved the pool.
  With a new quote it goes through, so the page must not call a swap failed when it cannot know.
- The steps of a job run one after another by themselves, so that must not follow the page's connection to the wallet, which is renewed when the wallet changes network or account.
  When it did, the renewal ran the stopped step again, and the wallet was asked for the old swap with nobody pressing.
- The receipt is read as part of the swap, so the amount is there when the page turns to "swap confirmed.", and other transfers to the wallet do not change it.

## Alternatives considered

- Sending the same swap again: it carries the least that just failed.
- Two presses, one for a new quote and one to confirm it: the page can read the quote by itself, and the person still sees the new least before the one press.
- Reading a new quote after the press and sending at once: the person would agree to a least they had not seen.
- Marking the old quote as out of date and reading it again: the page keeps showing the old amounts, and can send them, until the new answer arrives.
- Counting the stopped swaps on the page and storing each quote under that count: the count starts again when the person leaves the page and comes back, while the old quote is still stored.
- The wallet's balance before and after as the amount received: anything else that reaches the wallet in between is counted too, and it takes two more reads.

## Consequences

- When the chain cannot be read after a swap stopped, the page says "a new quote could not be read yet." and keeps "try again" off until it can.
- A redemption's confirmed page still shows its estimate, marked with "≈".

## Plain version

Before, pressing "try again" after a failed swap asked for the old amount again, so it usually failed again and cost the network fee again.
Now the page looks up the new price by itself, shows the new smallest amount you can get, and only then lets you press "try again".
When a swap works, the page shows the amount that really reached your wallet.
If you cancel the swap in your wallet, the page no longer says it worked.
