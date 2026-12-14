# The USD Prime page's words match what the contracts do

Status: decided.
Decided by Stephen on 2026-12-13, approving a plan of interface fixes drawn from a role-play of the vault's savers, borrowers, operator and admin, which found these words and layouts wrong.
And, of the deposits-off notice, in his words: "remove that before launch part of the deposits are off message".
His standing rule for this interface applies: text stays minimal, and an explanation sits behind a small info icon.
The exact wording, the six decimals, the word "paused" and where each explanation sits were chosen by the implementing agent, open to his review.

## Question

Where the USD Prime page said something the contracts do not do, or drew it so it could not be read, what does it say and draw instead?

## Decision

- A request's title adds ", checked" only once DiversiFi has checked it: approved into the vault's queue, turned down, or handed back at the check.
  A request still waiting to be checked, cancelled, or held aside before its check does not say it.
- A request's "Requested" time is when the wallet made it.
  For a request a screening contract approved into the vault, that is the time at the screening contract, which the vault's own record replaces with the time of approval.
- A settled request whose claim waits says "Claim it above": the claims panel sits above the wallet's requests.
- For a checked wallet, the first withdrawal step is "Request and check", and a withdrawal still waiting to be checked is marked there.
  The settlement step's "Cannot be cancelled" then marks only requests that can no longer be cancelled.
- Share value shows six decimals, all of USDC's, so 1.000196 no longer reads 1.0001.
- Max fills the balance as the form shows it, two decimals, and the request still sends every last unit.
- The investments pie's names and tags never break letter by letter: the legend moves under the ring when beside it would leave the names too little room.
- A loan's agreed and penalty rates read as the terms state them, such as 10.00% a year.
  Each one's info icon says interest is added every second and gives what that comes to over a full year, such as 10.52%.
- A borrower with a late call reads "paused" in the pie's rate column, not 0.00% a year.
  The late part's info icon says the vault counts no interest on the loan while any repayment is late, and that the borrower still owes it.
- The deposits-off notice no longer mentions launch.

## Reasoning

Each wrong word told a saver or a borrower something false about their own money: that a request was checked or could not be cancelled when it could, when they asked, where to claim, what a share is worth, or what a loan costs.
The contracts are unchanged; only what the page says about them moves.

Six decimals are all USDC has, so the share value is shown exactly as far as the asset can count it.
The pie's rows still show what each place earns now as yearly growth, the same basis as the vault's projected rate and Aave's supply rate, so they can be compared; the agreed rate is shown as agreed, with the compounded figure one hover away.
A late loan earns the vault nothing while it is late, but its rate is not zero and the money is still owed, so "0.00%" read as a loan made for nothing.

## Alternatives considered

- Dropping ", checked" from every title: the word helps once it is true, and the route notice already explains checking.
- Showing the compounded rate under "Agreed rate" with a note beside it: the figure a borrower signed is the one they look for.
- Writing "0.00% a year (late)": the number is the part that was wrong.
- Four decimals for every amount: only one share's value grows slowly enough to need more.

## Consequences

Every vault page's share value shows up to six decimals, since they share `formatSharePrice`.
The other vault kinds' Max still fills the balance to its last decimal (`VaultActionForm.tsx`).

Plain version: the page now says only what is true about each request and each loan, shows a share's value down to the smallest unit USDC has, and keeps names readable on a laptop screen.
