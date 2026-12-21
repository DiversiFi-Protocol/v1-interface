# USD Prime's page says settlement takes one month, in fewer words, beside request forms of one height

Status: decided.
Decided by Stephen on 2026-12-18, in three asks about the USD Prime Vault page.
Of the settlement time, in his words: "change the settlement time from not published to one month".
Of the settlement step's sentence: "this statement is too wordy... The vault operator settles the queue in the order requests joined in as capital becomes available."
Of the request forms: "let's fix the deposit and withdrawal forms so that they're the same height as each other. The withdrawal form has one extra field and so it's sized slightly differently which is annoying."
His standing rules for this interface apply: text stays minimal, and text is aligned by how it appears on the page, not only by its boxes.
The typical wait's wording, "joined" for the spoken "joined in", a list's own estimate still taking precedence, and which parts of each form sit at its foot were chosen by the implementing agent, open to his review.

## Question

The withdrawal steps said USD Prime's settlement time was "Not published", the settlement step explained it in two long sentences, and the withdrawal form stood taller than the deposit form beside it because of its Available now line.
What do the steps say, and how do the two forms line up?

## Decision

- **One month.**
  The settlement step's time reads "One month", and Typical wait reads "One month after the request.", wherever the vault list sets no `estimatedReadySeconds` for the vault.
  A list that sets one still has its estimate shown, as before, since the request forms' info text reads the same estimate.
  Worst case is unchanged: nothing on chain makes DiversiFi settle by any time.
- **One sentence.**
  The settlement step reads "The vault operator settles the queue in the order requests joined as capital becomes available."
  It drops "everyone in one batch at the same share price" and "If the fees due then are above your maximum, the request is handed back whole."
- **One height.**
  Side by side, the deposit and withdrawal request forms stand at one height, and what follows each form's figure lines, its notes and its buttons, sits at the form's foot.
  The rows both forms share keep one height each, the buttons line up, and the deposit form leaves blank the space where the withdrawal form shows Available now.
  Stacked at phone width, each form keeps its own height.

This supersedes one sentence of `docs/decisions/2026-12-13-usd-prime-withdrawal-form-says-what-can-be-paid-today.md`, "The usual wait between a request and its settlement is not shown yet": the page now gives DiversiFi's one month instead of a wait measured from past settlements.

## Reasoning

One month is the settlement time DiversiFi gives savers, so the page states it rather than calling it unpublished.
It is DiversiFi's own figure, not one measured on chain, which is why Worst case still says nothing on chain bounds the wait.
"Joined" matches the request list's own line, that requests are processed in the order they joined their queue.
The dropped clauses are said elsewhere on the page: each request form's info text says DiversiFi settles in order at the share price of that moment, and the expected fee's info text says a request whose fees rise above its max fee is handed back whole.
Stretching both forms to the taller one's height follows their content in every state, a wrapped note or a split's second button included.
Putting the notes at the foot with the buttons, not the buttons alone, keeps a note both forms show, such as "Connect a wallet first.", on one line across them.

## Alternatives considered

- Setting `estimatedReadySeconds` to 30 days in the vault list: the devnet's list is written outside this repository, by dfi-vaults' devnet script, and the page would read "About 30 days, our estimate", not one month.
- Reading the vault's `TYPICAL_SETTLEMENT_SECONDS`: the contract states one day there, not the month asked for.
- One month even where a list sets an estimate: the steps and the forms' info text would then give two different waits.
- Keeping "joined in": "joined" reads the same as the request list's line.
- A fixed form height, or an empty row in the deposit form: either breaks once a note wraps or the split adds a button.
- Only the buttons at each form's foot: a note both forms show would then sit at two heights.

## Consequences

The other request vaults' steps still say "Not published" where their list sets no estimate.
The page's one month and the vault's `TYPICAL_SETTLEMENT_SECONDS` of one day now differ; the contract's constant changes nothing on chain.
A note only one form shows, such as a withdrawal over what is available now, sits above that form's buttons with no partner in the other form.

Plain version: the page now says a withdrawal takes one month to settle, says how the queue is settled in one short sentence, and draws the deposit and withdrawal boxes the same height with their buttons level.
