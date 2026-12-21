# The account's holdings run from the greatest to the least, without zeros

Status: decided.
Decided by Stephen, 2026-12-20, looking at the Account page's total value: "sort the holdings from top to bottom in order of greatest to least and don't display anything that has zero value."
What counts as zero, and where a holding without a dollar figure goes, were chosen by the implementing agent, open to his review.
It replaces the fixed order of the list that `2026-12-19-account-block-at-the-top-of-the-menu.md` left in place, and widens its rule that a basket coin is listed only where the wallet holds it to every holding; the rest of that record stands.

## Question

The page listed DFiUSD first, then each vault, then the basket's coins, whatever each was worth, and showed DFiUSD and the vaults at $0.00 where the wallet had none.
In what order does the list run, and what does it leave out?

## Decision

- The list and the bar above it run from the greatest dollar value to the least.
- A holding worth nothing has no row, and one worth under a cent counts as nothing, since dollars are cut to the cent and its row would read $0.00.
  It still counts in the total.
- A holding that has not read keeps its row with a dash, and one known only as a lower bound keeps its row at "at least $0.00": neither is known to be zero.
- A vault with no dollar price goes below every holding that has one, and a holding that has not read goes last.
- Each holding keeps its own color wherever it lands in the list.

## Reasoning

- Stephen asked for the order and for no zeros.
- The page shows a dash for what it could not read so that a missing figure never passes for a loss; dropping the row would hide that something is missing while the total reads a dash.
- A color that followed the place in the list would move from one holding to another as their values cross.

## Alternatives considered

- Leaving out only an exact zero: not chosen; a wallet with a leftover fraction of a cent would still show a row of $0.00.
- Leaving out whatever has not read: rejected; the total would read a dash with nothing on the page to say why.

## Consequences

- A wallet with nothing shows its total of $0.00 and no list.
- The Vaults panel under it is unchanged: it lists every vault the network has, held or not.

Plain version: on your account page, what you have the most of is at the top and what you have the least of is at the bottom.
Anything you have none of is not shown.
Something that has not loaded yet still shows, with a dash, because nobody knows yet whether it is zero.
