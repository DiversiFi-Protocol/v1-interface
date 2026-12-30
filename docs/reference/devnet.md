# The devnet build

> **This file owns:** the devnet wallet (`src/devnet/devnetWallet.ts`, `src/devnet/DevnetWalletPicker.tsx`, `DEVNET_WALLET_IN_BUILD`, `DEVNET_WALLET_LABELS`) and when it is offered, the chain a devnet served to other devices reads, how it is built and what its accounts hold (`scripts/devnet-chain.sh`), the hosted site on port 5181 and the services that keep it running, the settings and command for serving the app on a local devnet to other devices and how such a page reaches the chain (`chainRpcForwarding`, `CHAIN_RPC_PEERS`, `DEV_SERVER_CHAIN_RPC`), running it over plain http, and the app screen on a network without a reserve manager (`RESERVE_MANAGER_AVAILABLE`, `PoolNotOnChain`).
>
> **This file does NOT own:** the vault list and `VITE_LOCAL_VAULTS` (`vaults.md`, "The vault list"), the browser tests' own injected wallet and their chain (`vaults.md`, "Browser end-to-end tests"), or the reasoning, which the decision records hold.
>
> **If you find a claim in this file's scope stated somewhere else, the other copy is the one to change.**

Tier-1 anchor: `docs/app.md`, "The devnet build".

## The devnet wallet

Decided in: `docs/decisions/2026-12-09-devnet-wallet-in-devnet-builds-only.md`.

- Ported from v2-interface's `src/devnet/` (origin/main `4b7316f`), the same wallet usd-prime-app copies, with its state built on first use (`devnetWallet()`) so a build without it drops all of it.
- Offered only when `devnetWalletEnabled` (`src/devnet/devnetWallet.ts`), which is `DEVNET_WALLET_IN_BUILD` (`src/constants/environment.ts`), holds: Vite mode neither `mainnet` nor `testnet`, `VITE_CHAIN_ID=31337` and `VITE_DEVNET_WALLET=true`.
  Vite writes these as literals, so on every other build the gate is the constant `false`; `devnetWalletConnectors()` then adds nothing, `AppShell` never mounts `DevnetWalletPicker`, and the bundler leaves the code out.
  `browser-e2e/devnetWallet.mainnetBuild.spec.ts` checks the mainnet bundle for its names, its labels and anvil's last default account.
- It is a wagmi connector, "Devnet wallet", ahead of ConnectKit's own (`src/providers/Web3Provider.tsx`), not an EIP-6963 announcement.
- It answers `eth_requestAccounts`, `eth_accounts`, `eth_chainId` (`0x7a69`) and the permission calls itself, refuses a switch to any other chain (4902) and bundled calls (4200), and forwards everything else, transactions included, to `VITE_LOCAL_RPC_URL`, where anvil signs for its unlocked default accounts.
  It holds no key.
- Before any request it asks the RPC for its chain id and refuses every request (4900, "is not the devnet") unless the answer is 31337.
  It keeps the first answer for the life of the page.
  When the RPC cannot be reached it keeps nothing, refuses that request (4900, "could not be reached") and asks again on the next one.
- `VITE_DEVNET_WALLET_LABELS` names roles as `index=label;index=label`, for example `5=Whitelisted depositor;7=Screened depositor;1=Operator` (the roles dfi-vaults' USD Prime devnet gives anvil's accounts).
  Labelled accounts come first in the order listed, the rest follow as "Anvil #N", and the first is the default.
- The picker sits at the foot of the app shell's side menu (`src/design/AppShell.tsx`, in the drawer below 1024px), in the app design's tokens (`DevnetWalletPicker.module.css`), so it is on every page in the shell and on none outside it; the chosen account and whether the wallet is connected are kept in `localStorage` (`devnet-wallet-account`, `devnet-wallet-connected`), so both outlive a reload.
- ConnectKit connects every wallet straight onto the app's network (`initialChainId`), since the devnet wallet refuses a switch to mainnet, ConnectKit's first chain.
- The app shell's network pill reads `DEVNET` on chain 31337 (`shell.md`, "The shell").

## The devnet chain

Decided in: `docs/decisions/2026-12-19-hosted-devnet-chain-holds-the-diversifi-world.md`, `docs/decisions/2026-12-20-hosted-devnet-site-reads-the-usd-prime-devnets-chain.md`.

- A devnet served to other devices reads one anvil holding the saved DiversiFi world (DFiUSD, its v2 reserve manager, mint-burn router, Uniswap v4 pools and savings funds), with the USD Prime Vault deployed on it by dfi-vaults' `script/usd-prime-devnet.sh`: the same chain the browser tests build (`vaults.md`, "Browser end-to-end tests").
  Given the world's records the app shows the DFiUSD section (`dfiusd.md`), and given the vault list it shows USD Prime.
  The hosted site reads the USD Prime devnet's chain, which is made the same way and kept on disk ("The hosted site").
- `scripts/devnet-chain.sh` builds it on `DEVNET_CHAIN_RPC` (default `http://127.0.0.1:8555`, the port dfi-vaults' script gives its devnet), from a dfi-vaults checkout (`USD_PRIME_CONTRACTS_DIR`) and the saved world (`DIVERSIFI_WORLD_DIR`), with the same defaults as `scripts/usd-prime-e2e-chain.sh`:
  - `up` starts anvil on 127.0.0.1 with the world loaded, in the background under a machine-resources reservation, deploys USD Prime on it and gives out the test coins (`fund`).
    Like dfi-vaults' own launcher, anvil runs in the dfi-vaults checkout and logs to its `deployments/anvil-<port>.log`, so the chain holds nothing in the copy of this repository that started it.
    It does nothing on a chain that already holds the world and a listed USD Prime Vault, and refuses a chain that answers without them.
  - `reset` keeps the anvil that answers running, empties it (`anvil_reset`), loads the world into it (`anvil_loadState`, sent over a WebSocket because the world is larger than anvil takes in one HTTP request), deploys USD Prime and gives out the test coins; everything on the chain before is gone.
    It then sets the chain's clock to the wall clock (`anvil_setTime`), since `anvil_reset` takes it back to when that anvil started, which on a long-running chain would date every later block, deposit and points reading that far in the past.
    It refuses 8555 while the USD Prime devnet runs there (`pids/anvil.pid` beside the saved world names a live process), since that devnet keeps its chain's history.
  - `fund` gives each of anvil's accounts 1,000,000 of every basket coin in the world's record, and of the listed USD Prime Vault's USDC, that it holds none of, and nothing else, so it can run on any chain holding the world and a second run sends nothing.
    The world alone funds only accounts #0 to #4, and the USD Prime deploy its roles with a USDC of its own, so without `fund` the devnet wallet's first account has nothing to mint DFiUSD with.
    None of these coins is in the account total, so an account that has not minted or deposited reads $0.00.
    It stops with an error naming the account and the coin when one of those transactions fails, one that was mined but failed on chain included, so a `fund` that exits 0 left every account holding every coin; `up` and `reset`, whose last step it is, stop the same way.
    Another `fund` then gives out what is missing; another `up` does not, since it finds the chain ready and does nothing.
  - `status` says whether the chain holds the world and the listed vault.
  - It refuses port 8546, the shared fuzz devnet, and `E2E_CHAIN_PORT` (default 8591), the browser tests' chain.
- The deploy writes the vault list to `USD_PRIME_MISC_VAULTS_PATH` (default `deployments/misc-vaults.json` in the dfi-vaults checkout).
  Every `up` on a new chain and every `reset` deploys a fresh, empty USD Prime Vault and replaces the chain's history, so the site and anything else that reads the chain from its start, such as an indexer, are restarted after it.
  On the same saved world the deploy lands at the same address each time.
- dfi-vaults' script on its own, where no chain answers, starts an empty anvil and deploys only USD Prime; a site served on that chain shows the notice in "A network without a reserve manager".

## Serving a devnet to other devices

Decided in: `docs/decisions/2026-12-18-devnet-chain-reached-through-the-site.md`.

A devnet build needs, in the environment or an env file of the Vite mode it is served in:

| Variable                        | Value                                                                                                                    |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `VITE_CHAIN_ID`                 | `31337`                                                                                                                  |
| `VITE_LOCAL_RPC_URL`            | `/chain-rpc`: a path, which the page reads on the address it was opened at                                               |
| `DEV_SERVER_CHAIN_RPC`          | the chain's RPC as this computer reaches it, e.g. `http://127.0.0.1:8555`, where the dev server forwards `/chain-rpc`    |
| `VITE_LOCAL_VAULTS`             | the vault list, `{"vaults":[...]}`, as dfi-vaults' `script/usd-prime-devnet.sh` writes it (`USD_PRIME_MISC_VAULTS_PATH`) |
| `VITE_LOCAL_DEPLOYMENT`         | the saved world's `deployment.json` as compact JSON (`jq -c .`), for the DFiUSD section (`dfiusd.md`)                    |
| `VITE_LOCAL_EXTRA_FUND_RECORDS` | the world's `deployment.unleveraged.json` as a JSON array (`jq -sc .`), naming its further savings funds                 |
| `VITE_DEVNET_WALLET`            | `true`                                                                                                                   |
| `VITE_DEVNET_WALLET_LABELS`     | `5=Whitelisted depositor;7=Screened depositor;1=Operator`                                                                |
| `VITE_APP_ENV`                  | `development` (optional)                                                                                                 |
| `VITE_WALLETCONNECT_PROJECT_ID` | optional; empty works for the devnet wallet                                                                              |

Serve it with the dev server bound to every address, in a mode other than `mainnet` or `testnet` (the default `development` mode reads `.env.development`, `.env.development.local` and `.env.local`, none of which are committed):

```bash
VITE_CHAIN_ID=31337 VITE_LOCAL_RPC_URL=/chain-rpc DEV_SERVER_CHAIN_RPC=http://127.0.0.1:8555 \
  VITE_LOCAL_VAULTS="$(jq -c . <vault list>)" \
  VITE_LOCAL_DEPLOYMENT="$(jq -c . <world>/deployment.json)" \
  VITE_LOCAL_EXTRA_FUND_RECORDS="$(jq -sc . <world>/deployment.unleveraged.json)" \
  VITE_DEVNET_WALLET=true VITE_DEVNET_WALLET_LABELS='5=Whitelisted depositor;7=Screened depositor;1=Operator' \
  machine-resources run -m 2G -c 2 -d "v1-interface devnet app" -- pnpm exec vite --host 0.0.0.0 --port 5181 --strictPort
```

Then open `http://<this computer's Tailscale address>:5181/vaults`, which opens the USD Prime vault's page (`vaults.md`, "Routes and navigation").
Port 5181 sits above the ports the v2 devnet's `devnet.sh` serves on, 5176 to 5180.
On the laptop that hosts the USD Prime devnet this server already runs ("The hosted site"); restart its service rather than starting a second server, which `--strictPort` refuses.

- The page reaches the chain only through the address it was opened at: `envVar.localRpcUrl` (`src/constants/environment.ts`) reads a path on the page's own origin, and the dev server forwards that path to `DEV_SERVER_CHAIN_RPC` (`chainRpcForwarding`, `vite.config.ts`).
  So the chain can listen on 127.0.0.1 alone, as `scripts/devnet-chain.sh` and dfi-vaults' `script/usd-prime-devnet.sh` start it, and the same server works from this computer (localhost) and from the Tailscale address.
- The dev server forwards the path only for peers on this computer (127.0.0.0/8, ::1) or on Tailscale (100.64.0.0/10, fd7a:115c:a1e0::/48), `CHAIN_RPC_PEERS` in `vite.config.ts`; any other peer, such as a device on the same Wi-Fi without Tailscale or this computer opening its own Wi-Fi address, gets the page and a 404 from the path, so the vault page says the vault did not answer.
  A peer it does answer reaches every RPC method of the chain, signing as anvil's unlocked accounts included.
- A dev server whose `VITE_LOCAL_RPC_URL` is a path and that has no `DEV_SERVER_CHAIN_RPC` refuses to start; `vite preview` forwards the same way, and a production build has nothing to forward it.
- An absolute `VITE_LOCAL_RPC_URL`, such as the browser tests' `http://127.0.0.1:8591`, is read as it is, and then has to be reachable from the device that opens the page.
- Vite answers any IP address as the host; a host name other than localhost needs `DEV_SERVER_ALLOWED_HOSTS` (`vite.config.ts`), which the browser tests use.

## The hosted site

Decided in: `docs/decisions/2026-12-19-hosted-devnet-chain-holds-the-diversifi-world.md`, `docs/decisions/2026-12-20-hosted-devnet-site-reads-the-usd-prime-devnets-chain.md`.

Three systemd user services on the laptop that hosts the devnet keep the site on port 5181 and what it reads running; `systemctl --user cat <service>` shows where each one's files are.

| Service                        | What it runs                                                                                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `dfi-devnet-usd-prime`         | the USD Prime devnet's `up.sh` (beside the saved world): the chain on 8555, the borrower and operator app on 5187, two depositor apps on 5186 and 5188 |
| `v1-interface-devnet-site`     | the site on 5181, from its own copy of the app                                                                                                         |
| `dfi-indexer-usd-prime-devnet` | the site's indexer on 5182, for points and the vault's history                                                                                         |

- `dfi-devnet-usd-prime` starts at login and starts again when its chain ends.
  It resumes the saved chain, runs `scripts/devnet-chain.sh fund` from the site's copy of the app, and counts as started then, without waiting for its apps or their indexer.
- The other two start after it and restart with it, since both read the chain from its start.
- The site and its indexer read that devnet's vault list, `world/misc-vaults.json`; the site lists only its `usd-prime` entry.
- The chain is anvil with `--state`: it is written to disk when it stops and every five minutes, so a restart keeps the test positions, and a crash loses at most five minutes.
- Its clock is ahead of the wall clock when a test on it moved time forward; `up.sh` then sets the first block after the newest one, and the chain counts on from there.
- The site's start script passes the world's records only when the chain holds the world's reserve manager at that start, so on a chain without the world the site opens on the notice rather than on a DFiUSD screen whose reads all fail.
- `rebuild-chain.sh` beside that start script restarts `dfi-devnet-usd-prime` and wipes nothing; a new chain, with newly deployed contracts and no history, is the USD Prime devnet's own `up.sh --fresh`, with the service stopped.

## Plain http

A page on a plain-http address other than localhost, such as the Tailscale address, is not a secure context, so `crypto.randomUUID` is undefined there.
The vault page and the devnet wallet use none of the secure-context features; the mint, burn and swap toasts take their ids from a counter (`newTransactionToastId`, `src/lib/transactionToastId.ts`) instead of `crypto.randomUUID`, as in v2-interface.
`browser-e2e/usdPrime.devnetWallet.spec.ts` runs on such a page (`PLAIN_HTTP_HOST`, `devnet.test` mapped to this computer), reaching the chain only through the site (`SITE_CHAIN_RPC_PATH`, with the chain's own port refused, as from a phone), and checks `isSecureContext` is false and `crypto.randomUUID` is undefined before it connects, requests a whitelisted deposit and claims it.

## A network without a reserve manager

Decided in: `docs/decisions/2026-12-09-app-screen-says-when-dfiusd-is-not-on-the-network.md`, `docs/decisions/2026-12-10-dfiusd-section-on-the-devnet-through-the-v2-reserve-manager.md`.

- `RESERVE_MANAGER_AVAILABLE` (`src/constants/contracts.ts`) is false where `RESERVE_MANAGER_ADDRESS` is the zero address, today only a local-chain build without the devnet's deployment record (`VITE_LOCAL_DEPLOYMENT`, `dfiusd.md`), such as the browser tests' private chain.
- There the DFiUSD section is not shown (`shell.md`, "The section config"), and `/` renders `PoolNotOnChain` (`src/design/PoolNotOnChain.tsx`, test id `dfiusd-not-on-chain`): "DFiUSD is not on this network.", and "go to USD Prime →" (the USD Prime vault's page) when the network lists it, in the app shell, instead of `AppScreen`, whose reading hooks are then never mounted; `/dfiusd` is not a page there.
