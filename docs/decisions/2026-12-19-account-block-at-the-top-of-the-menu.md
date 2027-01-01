# The account sits at the top of the menu and opens a page of the wallet's figures

Status: decided; superseded in part by `2026-12-20-account-holdings-greatest-first-without-zeros.md`: the page lists the holdings from the greatest value to the least and leaves out every holding worth nothing, not only a basket coin.
Superseded in part also by `2026-12-20-logo-at-the-top-left-of-the-menu.md`: the logo is back at the top of the menu, above the account block, and no longer in the top bar on a wide screen.
Superseded in part also by `2026-12-20-my-account-capitalized-without-settings.md`: the block and the page say "My Account", and the page has no settings.
Superseded in part also by `2026-12-27-account-total-counts-only-diversifi-products.md`: the total counts only DFiUSD and the vault positions, not the basket's stablecoins in the wallet, and is called "total in DiversiFi".
Decided by Stephen on 2026-12-19, approving a plan for this interface: "I want the account details to be in the top left, and it should not be a part, a subsection of my portfolio over you. just remove that entire subsection and just replace it with my account and then it should show their address in small text and their total diversify portfolio value to value all their diversify holdings. And it should link them to a page that shows like a bunch of interesting stats about their account."
On that plan he chose the top of the side menu, in place of the logo row, over the left of the top bar, and live chain figures only over adding lifetime deposited, withdrawn and earned.
While it was built he added points: "for the account page that's showing all the interesting stats and graphics about the user's account, we're going to need that to also display their points. And we also want their points to display somewhere permanently on the page to draw attention to the fact that there's a point system. So like right next to where their account link is in the top left corner, let's put points somewhere on that always on account dashboard."
On review he decided what the total counts: "Let's just plan for this to be their total account value, including things that are not diversified. But let's start out only counting these things that we're tracking. So yeah, DeFi USD. And all of their savings product positions. Okay." With it he chose to count the stablecoins of DFiUSD's basket in the wallet at a dollar each, as the plan had proposed.
The dash rules, where the logo went and the page's layout were chosen by the implementing agent, open to his review.

## Question

The side menu listed Account as a section under a "my portfolio overview" heading, below the products.
Stephen wanted the account in the top left instead, as one block with the wallet's address and the value of everything it holds in DiversiFi, opening a page of figures about the account, and the wallet's points beside it on every page.
Where does that block sit, what does its total count, and what does the page show?

## Decision

- The "my portfolio overview" heading and its Account entry are gone; the menu's headings are diversified tokens, diversified savings and vaults.
- The top of the side menu is the account block, on every page: on a wide screen it is always in view, and on a phone it heads the drawer.
  Connected, it shows "my account", the wallet's short address in small text, the account's total value in dollars and its points, and opens `/account`.
  Without a wallet it says "connect wallet" and opens the wallet list.
- DiversiFi's logo, which the block replaced at the top of the menu, moves to the top bar: the mark and the name on a wide screen, the mark alone on a narrow one, as before.
- The total is the account's total value, counting what the app tracks: the wallet's DFiUSD where the network has it, its position in each listed vault, shares waiting in a withdrawal request included at today's worth, and each stablecoin of DFiUSD's basket in the wallet (USDC, USDT and the rest) at a dollar a coin.
  The page lists a basket coin only where the wallet holds it; other coins in the wallet are not tracked and not counted.
- A USD Prime position counts in dollars, one USDC to the dollar, on every network, the devnet's mock USDC included.
  A vault whose asset the app does not price at a dollar is shown in its own units and left out of the total, which then reads "at least".
- Until every part has read, the total is a dash: never a smaller sum shown as the whole.
  A part known to be a lower bound (a USD Prime position whose requests did not all read, or one frozen with claims waiting) makes the total read "at least".
- `/account` stays the page, no longer a section: the wallet's full address with a link to the block explorer, the total with each holding's value and share of it on a bar, the points with the hour they are counted to and each pool's share, each vault position with its shares, one share's value and its waiting requests, and the settings.
- Points are read from DiversiFi's indexer, whose points ledger counts them (`GET /v1/points/{chainId}/{wallet}`).
  Where the build names no indexer, or the indexer serves no points on its chain, the block and the page show a dash, never zero, and the page says points are not served on this network yet.

## Reasoning

- The top of the menu is in view on every page of a wide screen without taking room from the page, and on a phone the drawer already holds the menu; the top bar's left would have left room only for a small figure on a phone.
- Stephen first asked for the total of "all their diversify holdings", and the first build left the basket's coins in the wallet out as not held in DiversiFi.
  On review he chose the total account value instead, starting with what the app tracks: DFiUSD, the savings positions and the basket's stablecoins, which the app already reads for the DFiUSD screen.
  The basket's coins are dollar stablecoins, so a dollar a coin is their worth without a price service.
- USD Prime takes only USDC, so its asset is a dollar wherever it runs; the devnet's mock USDC is not on the app's list of dollar coins, and the devnet is where the block is used.
- A total that quietly leaves out a part that did not load reads as a loss of money; a dash says it is not known yet.
- Points read zero for a wallet that has earned none, so a build without the service has to say something else, or it would tell every saver they have none.
- Every figure on the page is read live from the chain or the indexer, so the page needs no new service and shows nothing it would have to keep.

## Alternatives considered

- The account block at the left of the top bar, where the small logo is: not chosen by Stephen; on a phone it has room only for a small figure.
- Lifetime deposited, withdrawn and earned on the page: not chosen by Stephen for now; it needs event scans or the indexer and overlaps the planned portfolio overview.
- Leaving the basket's coins in the wallet out of the total, as the first build did: not chosen by Stephen; he wants the account's total value.
- Counting every coin in the wallet: not now; the app tracks only the basket's coins and would need prices and a token list for the rest.
- Leaving a vault that did not read out of the total: rejected; it shows a smaller total as if it were whole.
- Showing points as 0 where no indexer serves them: rejected; it says the wallet earned nothing.
- Keeping the logo at the top of the menu above the block: rejected; the block is the top-left item Stephen asked for, and the top bar already carried the mark on narrow screens.

## Consequences

- The Account page has a route of its own in `src/App.tsx` and no entry in `APP_SECTIONS`; the menu has no way to it but the account block.
- The account block and the page share one total, so they always agree.
- The page's points need an indexer with a points schedule on the build's chain; until the devnet has one, its points read a dash.

Plain version: your account is now the first thing in the menu, top left, with your address, how much your holdings are worth and your points.
Pressing it opens a page with more about your account.
The total adds up your DFiUSD, your savings and the stablecoins behind DFiUSD in your wallet, each coin counted as one dollar, and shows a dash instead of a wrong number while something has not loaded.
