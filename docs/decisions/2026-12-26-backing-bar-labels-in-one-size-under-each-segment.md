# Under the backing bar, a coin's percentage is the size of its name, and both sit under the middle of its segment

Status: decided.
Decided by Stephen, 2026-12-26: "the percentages of the DeFi USD basket are slightly off. Or rather they're overlapping with some of the markings. So let's center those percentages a little bit differently or change the font size. Yeah, make them smaller and make them the same size as the font of the token that they're representing."
Where the labels sit was chosen by the implementing agent, open to his review.

## Question

On the DFiUSD page a coin's percentage was drawn larger than its name and began at the left end of its segment.
With seven coins, four of them at 10%, GHO's percentage lay on FDUSD's name and mark at desktop and phone widths.
How are the names and percentages drawn so that each can be read?

## Decision

- A coin's percentage has its name's font size.
- A coin's mark and label stand under the middle of its segment.
  The first coin's keep to the bar's left end and the last coin's to its right end, in line with the text around the bar.
- Where the segments are too narrow for one row, the labels take two rows that never share a line, with the last coin's in the lower one.

## Reasoning

- The size is what Stephen asked for.
- The size alone does not clear the labels.
  Measured with only the size changed, GHO's percentage still touched FDUSD's mark on a 390px screen, and FDUSD's name still ran under frxUSD's percentage on a 1440px one.
- Under the middle of its segment, a label can reach into half of the segment on either side, which is enough down to a 320px screen.

## Alternatives considered

- Only the smaller size, with the labels left where they were: rejected; labels still touch, on a phone and on a computer.
- A size smaller than 11px on a phone: rejected; too small to read, and the names would shrink with it.

## Consequences

- Two neighboring coins that shrink far enough can still run out of room for their labels.
  Measured with GHO at 5.4% and FDUSD at 8.1% of the reserve, against targets of 10% each, labels touch on a 320px screen and are clear on a 390px one.

Plain version: under the colored bar, each coin's percentage is now as small as its name, and both sit under the middle of the coin's own color, so nothing is drawn on top of anything else, on a computer or a phone.
