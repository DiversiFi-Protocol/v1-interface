# The hosted devnet's chain holds the saved DiversiFi world, so its site shows DFiUSD

Status: superseded in part by `2026-12-20-hosted-devnet-site-reads-the-usd-prime-devnets-chain.md`: the hosted site now reads the USD Prime devnet's saved chain, which a service starts at login, rather than a chain of its own that `rebuild-chain.sh` builds.
Decided by Stephen, 2026-12-19, reviewing the hosted devnet site: it must still show DFiUSD, since this devnet work is going to become the whole site.
How it is done (the world loaded into the chain, the script that builds it, the check in the site's start script) was chosen by the agent that built it.
It applies `2026-12-10-dfiusd-section-on-the-devnet-through-the-v2-reserve-manager.md`, which ruled that the devnet must show DFiUSD, to the hosted devnet; that decision itself stands.

## Question

The hosted devnet site on port 5181 opened on "DFiUSD is not on this network." and its menu listed only USD Prime.
Its chain on 127.0.0.1:8555 had been started by dfi-vaults' `script/usd-prime-devnet.sh`, which deploys only the USD Prime Vault onto an empty anvil, and the site was given no DiversiFi deployment record.
The full USD Prime devnet, whose v1 site on port 5188 had shown DFiUSD, loaded a saved DiversiFi world before deploying USD Prime, but it no longer runs.
How should the hosted devnet show DFiUSD?

## Decision

- The chain a devnet is served on holds the saved DiversiFi world (`pristine-anvil-state.json`, with its records `deployment.json` and `deployment.unleveraged.json`) with the USD Prime Vault deployed on it by dfi-vaults' own script, the same chain the browser tests build.
- `scripts/devnet-chain.sh` builds it: `up` starts anvil with the world and deploys USD Prime; `reset` empties an anvil that already answers (`anvil_reset`), loads the world into it (`anvil_loadState`, over a WebSocket) and deploys USD Prime; `status` reports.
- The hosted site's start script passes the world's records as `VITE_LOCAL_DEPLOYMENT` and `VITE_LOCAL_EXTRA_FUND_RECORDS` only when the chain holds the world's reserve manager when the site starts.
- On the laptop that hosts it, `rebuild-chain.sh` beside the site's start script runs `reset` (or `up` when no chain answers) on 127.0.0.1:8555, then restarts the site and the USD Prime devnet indexer.

## Reasoning

- DFiUSD on the devnet is DiversiFi's v2 deploy: the reserve manager, DFiUSD, the mint-burn router, Uniswap v4 pools with liquidity, savings funds and test balances.
  The saved world already holds all of it and the browser tests already build on it, so loading it reuses a known state rather than a second way to deploy DiversiFi.
- dfi-vaults' script deploys onto whatever chain answers, so loading the world first and deploying USD Prime after puts both on one chain, which the site reaches through its one `/chain-rpc`.
- `reset` keeps the anvil that answers running, so a rebuild stops no process and needs no new port, and the indexer and the vault list keep following 127.0.0.1:8555.
  The world's state is larger than anvil takes in one HTTP request, so it is sent over a WebSocket.
- The start script's check keeps the site truthful: a record whose contracts are not on the chain would give a DFiUSD screen whose every read fails, while the notice says what is true and points to USD Prime.
- The Ethereum build already shows DFiUSD from the v1 BackingPool, with the v1 wind-down notice; this changes nothing in any build, only which chain and settings the hosted devnet runs with.

## Alternatives considered

- Keeping the hosted chain with USD Prime alone, and the notice: rejected; Stephen asked that the hosted devnet still show DFiUSD.
- Deploying DiversiFi's v2 contracts fresh onto the USD Prime chain: rejected; it needs another repository's deploy and the seeding of reserves, pools and balances, all of which the saved world already holds.
- Starting a second chain with the world on another port and moving the site to it: rejected; the indexer and dfi-vaults' vault list follow 127.0.0.1:8555, and the old chain would keep running beside it.
- Passing the world's records to the site whether or not the chain holds the world: rejected; on a chain without the world every DFiUSD read would fail.

## Consequences

- A rebuild throws away everything on the hosted chain, test deposits and requests included, and deploys a fresh, empty USD Prime Vault; the site restarts and the indexer reads the chain again from block 0.
  The first rebuild moves USD Prime off the address the USD-Prime-only chain gave it; later rebuilds from the same saved world deploy it at the same address again.
- Nothing keeps the hosted chain running across a reboot, as before; `rebuild-chain.sh` then starts one holding both DFiUSD and USD Prime, where dfi-vaults' script alone would bring back only USD Prime, and a site on such a chain shows the notice instead of broken DFiUSD screens.
- The hosted devnet carries the world's accounts and balances: anvil's account #3 holds test coins and DFiUSD to swap, mint and redeem with, and USD Prime's roles (#1 operator, #5 whitelisted depositor, #7 screened depositor) are funded by the USD Prime deploy as before.

Plain version: the shared test website showed USD Prime but not DFiUSD, because its test blockchain had only the USD Prime contracts on it.
Now the test blockchain is first filled from a saved copy of DiversiFi's contracts, and USD Prime is added on top.
The website is told where DiversiFi's contracts are only when they really are on that blockchain, so it never shows a DFiUSD page that cannot load.
Rebuilding the test blockchain this way wipes whatever test deposits were on it.
