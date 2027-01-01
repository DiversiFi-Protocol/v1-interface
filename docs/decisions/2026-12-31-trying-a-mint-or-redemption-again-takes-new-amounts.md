# Trying a v2 mint or redemption again takes new amounts

Status: decided.
Decided on 2026-12-31 by the implementing agent, while fixing a "try again" that kept the limits of the first review, open to Stephen's review.
This replaces what `2026-12-28-trying-a-swap-again-takes-a-new-quote.md` says about a mint and a redemption on the v2 reserve manager; the rest of that record stands.

## Question

Which limits does "try again" send after a v2 mint or redemption did not go through, and what does the page show before it?

## Context

A v2 mint or redemption is sent with a limit per coin: at most 1% more, or at least 1% less, than the amount in the review.
"try again" sent the stopped request once more, held to the amounts first reviewed.
When it had stopped because the basket had moved past those limits, the next one was refused the same way until the person closed the review and started over.
The mint's review showed only the total across the basket, although its limits are per coin.

## Decision

- When a v2 mint or redemption itself stops, reverted or declined in the wallet, the page drops the amounts it was prepared from and reads them again, as it does for a swap.
  The review stays open, its amounts show "…" until the new ones arrive, and "try again" is off until they show.
  One press then sends the request with limits 1% from the amounts shown.
- The review lists each coin's amount for a mint as it does for a redemption, on the first review too.
- An approval that stops still resumes where it stopped, and so do a mint and a redemption on v1, which has no limits.
- When the wallet's answer is lost, the page says the mint or redemption may have been sent and to check the wallet, as it does for a swap.

## Reasoning

- The limits exist so that a person never pays or receives more than 1% away from what they agreed to, so new limits need new amounts on screen before the press.
- The basket can move without the total moving: a change of target shares leaves a mint's total the same and changes every coin.
  With only the total shown, the person would agree to limits on amounts they had not seen.
- A declined request drops its amounts too, because wallets warn about a request that would fail and the person declines it there.
- The amounts are dropped where the request is sent, so it also happens when the person left the page while the request was waiting.
- Allowances are dropped with them, so an approval that already went through is not asked for again, and a coin the mint now takes more of than was approved is.
- A mint or redemption whose answer was lost may have gone through, and a second one at new limits would go through as well, so the page must not call it failed when it cannot know.

## Alternatives considered

- Keeping the first review's limits: they are the ones that just failed.
- Reading new amounts after the press and sending at once: the person would agree to limits they had not seen.
- Closing the review when a request stops, so the person starts over: it takes more presses and says nothing about what happened.
- Showing the new total alone for a mint: the total can stay the same while each coin's amount changes.
- Reusing the swap's own drop for all three: a stopped swap would empty the mint's amounts and a stopped mint the swap's quote, which neither needs.

## Consequences

- When the chain cannot be read after a request stopped, the page says "new amounts could not be read yet." and keeps "try again" off until it can.
- A mint shows no amounts while the basket the page lists lacks a coin the mint takes, because the person would not be shown it.

- The new amounts can take more of a coin than the wallet holds, so the review checks the balance as the form does and offers nothing it cannot pay.

## Plain version

Before, pressing "try again" after a failed mint or redemption asked for the old amounts again, so it usually failed again.
Now the page looks up how much of each coin it takes or pays now, shows it, and only then lets you press "try again".
