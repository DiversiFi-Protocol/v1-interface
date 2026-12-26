# USD Prime's contract keeps one day as its settlement time, beside the page's one month

Status: decided.
Decided by the project owner on 2026-12-26, choosing "One day, kept on purpose" from the options below, with one day meaning the wait when the vault already has the cash.
The implementing agent had recommended changing the contract to one month before deposits open.

## Question

The USD Prime page tells savers that settlement takes one month (`docs/decisions/2026-12-18-usd-prime-settles-in-one-month-with-level-request-forms.md`).
The vault on Ethereum mainnet states one day in its constant `TYPICAL_SETTLEMENT_SECONDS`, and its lens passes that on as `settlementDelaySeconds()`.
dfi-vaults' own test and changelog called that one day a placeholder, and the implementing agent found no record of anyone deciding on it.
Is the contract changed to one month, or do the two figures differ on purpose?

## Decision

The two figures differ on purpose, because they say different things.

- **One month, on the page,** is the settlement time DiversiFi gives savers.
- **One day, in the contract,** is the typical wait when the vault already has the cash to pay a withdrawal.

Neither is a deadline: nothing on chain makes DiversiFi settle by any time, as the page's Worst case says.
The contract is not upgraded for this, and the page does not read its figure.

## Reasoning

The owner chose between the options without giving a further reason, so what follows is what the options rested on, not a reason in the owner's words.

- The meaning fits the contract's own interface: dfi-vaults' `IDFIVault` describes `settlementDelaySeconds()` as the typical wait between a redemption request and its settlement when liquid assets cover it.
- The constant enforces nothing on chain, and no DiversiFi app shows it to savers.
- Changing it takes an upgrade of the vault: the code replaced, every proof run again on the new code, and the admin's signatures, for one figure that is only displayed.

On 2026-12-26, at mainnet block 26717512, the vault and the lens each answered 86,400 seconds.

## Alternatives considered

- One month in the contract, by an upgrade before deposits open: it would give one answer everywhere while no saver's money is in the vault, at the cost of an upgrade for this figure alone.
- One month in the contract with the vault's next upgrade: the change would be recorded as owed, and as no upgrade is planned, the contract would state one day until one is.
- A new lens that answers one month by itself: ruled out by the implementing agent before the question was asked, because the vault itself would still state one day.

## Consequences

- An app that shows the contract's figure without its condition tells savers one day where DiversiFi says one month.
  Showing the condition beside the figure in any app DiversiFi builds is the implementing agent's suggestion, open to the owner's review.
- The difference is not a defect to fix, and a later upgrade of the vault leaves the constant as it is unless a new decision changes it.
- Both figures are DiversiFi's statements, not waits measured from past settlements.

Plain version: the website says a withdrawal takes one month to settle, and the contract says one day.
That is on purpose.
One day is the usual wait when the vault already holds enough cash, and one month is what DiversiFi tells every saver.
Neither one is a promise the contract enforces.
