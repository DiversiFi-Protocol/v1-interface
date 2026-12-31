# The account total counts only DiversiFi's own products

Status: decided.
Decided by Stephen, 2026-12-27, on a plan for counting every coin, app deposit and network in the total: "Let's just change this to be only things on our platform. So our own products, meaning our index tokens and the vault holdings, everything else off of the Diversified platform is not counted, including the underlying assets. They're part of our products."
And on where the figures come from: "We shouldn't need any external API calls for that."
He then approved the rewritten plan, whose question about the stablecoins behind DFiUSD he left at its default, that they are not counted.
The label "total in DiversiFi" and the info icon's words were proposed on that plan and approved with it.
It replaces `2026-12-26-account-total-counts-coins-chainlink-prices.md`, and the part of `2026-12-19-account-block-at-the-top-of-the-menu.md` that counts and lists the basket's stablecoins and calls the figure the account's total value.
The dash and "at least" rules of the 2026-12-19 record stand, and so does `2026-12-20-account-holdings-greatest-first-without-zeros.md`.

## Question

The total had grown from DFiUSD and the vault positions to the basket's stablecoins, ETH and 96 other coins, and still left out other coins, deposits in other apps and other networks.
Should it go on to count a wallet's whole worth, or only what the wallet holds in DiversiFi?

## Decision

- The total counts the wallet's index tokens, DFiUSD today, at a dollar each, and its position in each listed vault, shares waiting in a withdrawal request included.
- Nothing else in the wallet is counted or listed: not ETH, not any other coin, and not the stablecoins behind DFiUSD or a vault's own asset while they sit in the wallet.
- An index token or a vault joins the total when it is added to the app's own lists (`INDEX_TOKENS`, `LISTED_VAULTS`).
- The total is a dash until every counted part has read.
  What is not counted never holds it back: DFiUSD's balance is read apart from the basket and its coins.
- The account block and the Account page call it "total in DiversiFi", and the info icon says "Counts your DFiUSD and your vault positions.", naming only what the network has.
- The list of other coins, their price code and the "Other coins" row are removed.

## Reasoning

- Stephen wants the figure to be about DiversiFi's products.
- The worth of the basket's stablecoins is already inside DFiUSD, so a stablecoin in the wallet is not a holding in DiversiFi.
- The total moves only when the wallet's DiversiFi holdings do, not with the price of ETH.
- A wallet's whole worth cannot be read from the contracts the app knows: it needs an outside company told each visitor's address, and any list kept by hand leaves something out.
- Both counted parts are read from their own contracts, over the connection the app already has.
- "Total value" would read as the whole wallet's worth, which the figure no longer tries to be.

## Alternatives considered

- Counting the basket's stablecoins in the wallet at a dollar each, as Stephen chose on 2026-12-19: offered again on the plan and not chosen; somebody with 1,000 USDC and nothing in DiversiFi would read $1,000.
- Keeping ETH and the list of coins at Chainlink's prices: rejected by Stephen; they are not DiversiFi's products.
- Counting every coin, deposits in other apps and other networks through a portfolio service: rejected by Stephen; it needs an outside service.
- Keeping the label "total value": not chosen; it would be taken for the whole wallet.

## Consequences

- A wallet that holds mostly other coins sees a much smaller total than before, and one with nothing in DiversiFi sees $0.00 and no list.
- The page no longer reads the price feeds or the balances of the other coins, one call every 30 seconds.
- On the devnet, an account given only test coins reads $0.00 until it mints DFiUSD or deposits in a vault.

Plain version: the total on your account now adds up only what you have in DiversiFi: your DFiUSD and your vault positions.
Your ETH, your USDC and any other coin in your wallet are not counted, even the coins DFiUSD is made of.
The app asks no other company for prices to work it out.
