# The account total counts ETH and every coin Chainlink prices on Ethereum

Status: decided.
Decided by Stephen on 2026-12-19: "Let's just plan for this to be their total account value, including things that are not diversified. But let's start out only counting these things that we're tracking."
That record, `2026-12-19-account-block-at-the-top-of-the-menu.md`, holds the first step; this one is the step he planned after it.
Which holdings outside DiversiFi are counted, where their prices come from and what the page says about the rest were chosen by the implementing agent, open to his review.

## Question

The total counted DFiUSD, the positions in the listed vaults and the stablecoins of DFiUSD's basket.
Stephen wants it to be the account's whole value.
Which other holdings can the app count and price, without showing a figure that is wrong?

## Decision

- On Ethereum mainnet the total also counts ETH and a fixed list of coins, each at a price the chain itself gives.
  A coin is on the list where Chainlink publishes a live price feed for it on Ethereum, or where its own contract says what it redeems for in a coin that is priced (wstETH in stETH, sDAI in DAI).
- The coins of DFiUSD's basket stay at a dollar each, as decided on 2026-12-19, and so does a savings coin that pays out one of them.
- Every balance and price is read in one call, so all of them are of one block, and read again every 30 seconds.
- A price older than the feed promises is not used.
  The coins it prices then show in their own units, and the total without them reads "at least", the rule a vault with no dollar price already had.
- Where that one call fails, the total is a dash and the list has a row "Other coins" at a dash, the rule for any part that did not read.
- An info icon beside the panel's title says what is counted and what is not: coins without a Chainlink price, deposits in other apps, and other networks.
- On Sepolia and the devnet nothing is added: their coins are test coins, worth nothing.

## Reasoning

- The app already reads Ethereum through its own provider, so prices on the chain need no new service or key, and no second company is told each visitor's address.
- A fixed list keeps out coins sent to wallets unasked, whose makers can give them any price; a total they inflate is worse than one that says what it leaves out.
- Chainlink says how often each feed is updated at least, so the app can tell a current price from an old one, which a price from a trading pool does not offer.
- Chainlink's feeds on Ethereum reach ETH, staked ETH, bitcoin on Ethereum, the larger stablecoins, gold and the larger app tokens.

## Alternatives considered

- A wallet service's list of balances and prices (Alchemy's, Zerion's, DeBank's): not now.
  It would find every coin and deposits in other apps, and it sends each visitor's address to that company or spends a paid plan.
  Alchemy's, checked on a public wallet, gave a dollar price to an airdropped coin nobody asked for.
- DefiLlama's prices for any coin: rejected; its terms allow personal use only.
- Prices from Uniswap pools for coins without a feed: rejected; one trade can move a thin pool's price, and with it the total.
- Coins deposited in lending apps, by their receipt coins: not now; a debt in the same app would have to be taken off, and leaving it out would overstate the account.
- Leaving a coin with an old price out of the total with no sign: rejected; the total would read lower with nothing to say why.
- A sentence on the page in place of the info icon: rejected; Stephen asked that explanations sit behind an icon.

## Consequences

- The total on mainnet still leaves out what the icon names, so it can read less than another app's figure for the same wallet, and never counts a coin it cannot price.
- The list is kept by hand: a coin or feed is added, or a feed Chainlink retires is replaced, by a change to `src/constants/walletCoins.ts`.
  A retired feed goes stale and drops its coins to their own units until then.
- Counting deposits in other apps and holdings on other networks needs a wallet service, which is a cost and a new party told the address, so it is Stephen's to decide.

Plain version: the total on your account page now also counts your ETH and other well-known coins, at prices published on the blockchain by a company called Chainlink.
If a price is too old, the page shows how many coins you have instead of a dollar figure and says "at least" before the total.
A small icon says what is not counted: coins without such a price, money you put into other apps, and coins on other networks.
