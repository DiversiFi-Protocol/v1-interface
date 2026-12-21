# The hosted devnet site reads the USD Prime devnet's saved chain, which starts at login

Status: decided.
Asked for by Stephen, 2026-12-20: no account on the hosted devnet site had a balance and its devnet wallet did not connect; then, told that every test chain was down, he asked for them all to run again.
How it is done (one chain for the site and the USD Prime devnet, the service that keeps it, the coins every account gets) was chosen by the agent that built it.
It replaces the part of `2026-12-19-hosted-devnet-chain-holds-the-diversifi-world.md` that gave the hosted site a chain of its own, built by `rebuild-chain.sh`; that the chain holds the DiversiFi world, so the site shows DFiUSD, stands.

## Question

The laptop that hosts the devnet restarted, and with it every test chain ended.
The hosted site on port 5181 came back by itself, as a service, with no chain behind it: every read failed, so every account showed no balance, and the devnet wallet, which first asks the chain for its id, refused to connect.
Its chain was not saved to disk, so the deposits on it were gone as well.
Starting the chain again also left half of the accounts at $0.00, because the saved DiversiFi world gives its coins to anvil's first five accounts only, while the wallet's menu opens on account #5, the whitelisted depositor.
Which chain should the hosted site read, what brings it back after a restart, and what should its accounts hold?

## Decision

- The hosted site and its indexer read the USD Prime devnet's chain on 127.0.0.1:8555 and that devnet's vault list.
  It holds the same DiversiFi world, with a USD Prime Vault and its history on it, and it is written to disk when it stops and every five minutes.
- The USD Prime devnet runs as a systemd user service, `dfi-devnet-usd-prime`, which starts at login, starts again when its chain ends, and counts as started once the chain is ready.
  The site and its indexer start after it and restart with it.
- Every one of anvil's accounts holds test coins: `scripts/devnet-chain.sh fund` gives each account 1,000,000 of every basket coin, and of the listed USD Prime Vault's USDC, that it has none of.
  `up` and `reset` do it too, and the service does it at each start.
- `scripts/devnet-chain.sh reset` refuses the USD Prime devnet's running chain, and `rebuild-chain.sh` beside the site's start script now restarts the service, which wipes nothing.

## Reasoning

- The site on 5181 and the borrower and operator pages on 5187 are used together, so they should show the same vault: a draw approved on one page is then seen on the other.
- Both devnets wanted port 8555, so only one of them could run at a time.
- A chain that saves itself keeps test deposits, requests and scheduled admin changes across a restart.
  A chain rebuilt at each start would show balances again, but every test position would be gone after each restart.
- The site cannot show a balance or connect without its chain, so what starts the site has to start the chain first.
- The account total counts the basket's coins, and the USD Prime Vault's test USDC is a separate coin the total does not count, so an account needs both: the first to read a balance, the second to try a deposit.
  An account that already holds a coin keeps what it has, so a restart never changes a balance someone is testing with.

## Alternatives considered

- A chain of the site's own on another port, beside the USD Prime devnet's: rejected; 5181 and 5187 would show two different vaults, and `2026-12-19-hosted-devnet-chain-holds-the-diversifi-world.md` had already ruled out a second chain on another port.
- A service that only builds the site's own chain again at each start: rejected; every restart would wipe the test positions, and it would hold port 8555 against the USD Prime devnet.
- Giving the coins to the three accounts the wallet names, and not to the rest: rejected; the wallet's menu lists all ten.
- Moving the wallet's first choice to an account the world already funds: rejected; account #5 is the vault's whitelisted depositor, the one a visitor tries a deposit with.

## Consequences

- The hosted site's vault is the one the USD Prime devnet's last `up.sh --fresh` deployed, with that day's contracts; showing newer contracts needs a new chain there, which ends the test positions on the old one.
- That chain's clock runs ahead of the wall clock whenever a test on it moved time forward, so dates on the site can read days ahead.
- Whatever is done on 5181 is seen on 5186, 5187 and 5188, and the other way round.
- The service runs while the user is logged in; before the first login after a restart nothing answers.
- `scripts/devnet-chain.sh up` and `reset` remain for a devnet served from a chain of its own.

Plain version: after a restart of the computer, the test website came back but the test blockchain it reads did not, so nobody had any money on it and the wallet could not connect.
Now the website uses the same saved test blockchain as the borrower and operator pages, and the computer starts that blockchain by itself when you log in.
It remembers the test deposits made on it.
Every test account is given some test coins, so none of them starts empty.
