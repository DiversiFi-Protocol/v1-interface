# The account total counts ETH and a list of other coins at Chainlink's prices

Status: superseded by `2026-12-27-account-total-counts-only-diversifi-products.md`: the total counts only DFiUSD and the vault positions.
Decided by Stephen on 2026-12-19: "Let's just plan for this to be their total account value, including things that are not diversified. But let's start out only counting these things that we're tracking."
That record, `2026-12-19-account-block-at-the-top-of-the-menu.md`, holds the first step; this one is the step he planned after it.
Which holdings outside DiversiFi are counted, where their prices come from and what the page says about the rest were chosen by the implementing agent, open to his review.

## Question

The total counted DFiUSD, the positions in the listed vaults and the stablecoins of DFiUSD's basket.
Stephen wants it to be the account's whole value.
Which other holdings can the app count and price, without showing a figure that is wrong?

## Decision

- On Ethereum mainnet the total also counts ETH and a fixed list of coins, each at a price the chain itself gives.
  A coin can be on the list where Chainlink publishes a live price feed for it on Ethereum, or where its own contract says what it redeems for in a coin that is priced (wstETH in stETH, sDAI in DAI), and where that price agrees with the market.
  The list is kept by hand and does not hold every such coin: Chainlink prices some whose market price is far from the feed's, and publishes new feeds after the list was made.
- The coins of DFiUSD's basket stay at a dollar each, as decided on 2026-12-19, and so does a savings coin that pays out one of them.
- Every balance and price is read in one call, so all of them are of one block, and read again every 30 seconds.
- A price older than the feed promises is not used.
  The coins it prices then show in their own units, and the total without them reads "at least", the rule a vault with no dollar price already had.
- Where that one call fails, the total is a dash and the list has a row "Other coins" at a dash, the rule for any part that did not read.
- An info icon beside the panel's title says what is counted and what is not: any other coin, deposits in other apps, and other networks.
- On Sepolia and the devnet nothing is added: their coins are test coins, worth nothing.

## Reasoning

- The app already reads each wallet's balances on Ethereum through its provider, Alchemy, so prices on the chain need no new company, key or plan: they come in one more call of the same kind.
- A fixed list keeps out coins sent to wallets unasked, whose makers can give them any price; a total they inflate is worse than one that says what it leaves out.
- Chainlink says how often each feed is updated at least, so the app can tell a current price from an old one, which a price from a trading pool does not offer.
- Chainlink's feeds on Ethereum reach ETH, staked ETH, bitcoin on Ethereum, the larger stablecoins, gold and the larger app tokens.
- A feed alone is not enough.
  On 2026-12-26 the feed for the stablecoin pmUSD said $1.00 while it traded near $0.26, and the one for uniBTC stood about 5% above its market, so neither is listed.

## Alternatives considered

- Alchemy's own list of a wallet's coins and their prices, for coins off the list and coins on other networks: not now.
  Alchemy is told each visitor's address already, so it adds no new party.
  It costs 480 of Alchemy's compute units per network on each read, where the one call the app makes now costs 26 (Alchemy's published costs, 2026-12-26).
  Checked on a public wallet, it gave a dollar price to an airdropped coin nobody asked for, so it needs a rule for which prices to believe.
- A portfolio service such as Zerion or DeBank, for deposits in other apps: not now.
  It would be a new company told each visitor's address, on a paid plan; Zerion's first was reported at $149 a month for 250,000 calls on 2026-12-26.
- DefiLlama's prices for any coin: rejected; its terms allow personal use only.
- Prices from Uniswap pools for coins without a feed: rejected; one trade can move a thin pool's price, and with it the total.
- Coins deposited in lending apps, by their receipt coins: not now; a debt in the same app would have to be taken off, and leaving it out would overstate the account.
- Leaving a coin with an old price out of the total with no sign: rejected; the total would read lower with nothing to say why.
- A sentence on the page in place of the info icon: rejected; Stephen asked that explanations sit behind an icon.

## Consequences

- The total on mainnet still leaves out what the icon names, so it can read less than another app's figure for the same wallet, a coin Chainlink prices that is not on the list included.
- The list is kept by hand: a coin or feed is added, or a feed Chainlink retires is replaced, by a change to `src/constants/walletCoins.ts`.
  A retired feed goes stale and drops its coins to their own units until then.
- Counting the rest is Stephen's to decide, in two parts that do not depend on each other.
  Coins off the list and coins on other networks can come from Alchemy, at its higher cost for each read and with a rule for prices it should not believe.
  Deposits in other apps need a portfolio service, which is a new party told the address and a paid plan.

Plain version: the total on your account page now also counts your ETH and other well-known coins, at prices published on the blockchain by a company called Chainlink.
If a price is too old, the page shows how many coins you have instead of a dollar figure and says "at least" before the total.
A small icon says what is not counted: any other coin, money you put into other apps, and coins on other networks.
