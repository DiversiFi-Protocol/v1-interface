# The devnet build

> **This file owns:** the devnet wallet (`src/devnet/devnetWallet.ts`, `src/devnet/DevnetWalletPicker.tsx`, `DEVNET_WALLET_IN_BUILD`, `DEVNET_WALLET_LABELS`) and when it is offered, the chain a devnet served to other devices reads and how it is built (`scripts/devnet-chain.sh`), the settings and command for serving the app on a local devnet to other devices and how such a page reaches the chain (`chainRpcForwarding`, `CHAIN_RPC_PEERS`, `DEV_SERVER_CHAIN_RPC`), running it over plain http, and the app screen on a network without a reserve manager (`RESERVE_MANAGER_AVAILABLE`, `PoolNotOnChain`).
>
> **This file does NOT own:** the vault list and `VITE_LOCAL_VAULTS` (`vaults.md`, "The vault list"), the browser tests' own injected wallet and their chain (`vaults.md`, "Browser end-to-end tests"), or the reasoning, which the decision records hold.
>
> **If you find a claim in this file's scope stated somewhere else, the other copy is the one to change.**

Tier-1 anchor: `docs/app.md`, "The devnet build".

## The devnet wallet

Decided in: `docs/decisions/2026-12-09-devnet-wallet-in-devnet-builds-only.md`.

- Ported from v2-interface's `src/devnet/` (origin/main `4b7316f`), the same wallet usd-prime-app copies, with its state built on first use (`devnetWallet()`) so a build without it drops all of it.
- Offered only when `DEVNET_WALLET_IN_BUILD` (`src/constants/environment.ts`) holds: Vite mode neither `mainnet` nor `testnet`, `VITE_CHAIN_ID=31337` and `VITE_DEVNET_WALLET=true`.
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
- The app shell's network pill reads `DEVNET` on chain 31337 (`src/design/AppShell.tsx`).

## The devnet chain

Decided in: `docs/decisions/2026-12-19-hosted-devnet-chain-holds-the-diversifi-world.md`.

- A devnet served to other devices reads one anvil holding the saved DiversiFi world (DFiUSD, its v2 reserve manager, mint-burn router, Uniswap v4 pools and savings funds), with the USD Prime Vault deployed on it by dfi-vaults' `script/usd-prime-devnet.sh`: the same chain the browser tests build (`vaults.md`, "Browser end-to-end tests").
  Given the world's records the app shows the DFiUSD section (`dfiusd.md`), and given the vault list it shows USD Prime.
- `scripts/devnet-chain.sh` builds it on `DEVNET_CHAIN_RPC` (default `http://127.0.0.1:8555`, the port dfi-vaults' script gives its devnet), from a dfi-vaults checkout (`USD_PRIME_CONTRACTS_DIR`) and the saved world (`DIVERSIFI_WORLD_DIR`), with the same defaults as `scripts/usd-prime-e2e-chain.sh`:
  - `up` starts anvil on 127.0.0.1 with the world loaded, in the background under a machine-resources reservation, and deploys USD Prime on it.
    Like dfi-vaults' own launcher, anvil runs in the dfi-vaults checkout and logs to its `deployments/anvil-<port>.log`, so the chain holds nothing in the copy of this repository that started it.
    It does nothing on a chain that already holds the world and a listed USD Prime Vault, and refuses a chain that answers without them.
  - `reset` keeps the anvil that answers running, empties it (`anvil_reset`), loads the world into it (`anvil_loadState`, sent over a WebSocket because the world is larger than anvil takes in one HTTP request) and deploys USD Prime; everything on the chain before is gone.
    It then sets the chain's clock to the wall clock (`anvil_setTime`), since `anvil_reset` takes it back to when that anvil started, which on a long-running chain would date every later block, deposit and points reading that far in the past.
  - `status` says whether the chain holds the world and the listed vault.
  - It refuses port 8546, the shared fuzz devnet, and `E2E_CHAIN_PORT` (default 8591), the browser tests' chain.
- The deploy writes the vault list to `USD_PRIME_MISC_VAULTS_PATH` (default `deployments/misc-vaults.json` in the dfi-vaults checkout).
  Every run deploys a fresh, empty USD Prime Vault and replaces the chain's history, so the site and anything else that reads the chain from its start, such as an indexer, are restarted after it.
  On the same saved world the deploy lands at the same address each time.
- dfi-vaults' script on its own, where no chain answers, starts an empty anvil and deploys only USD Prime; a site served on that chain shows the notice in "A network without a reserve manager".

## Serving a devnet to other devices

Decided in: `docs/decisions/2026-12-18-devnet-chain-reached-through-the-site.md`, `docs/decisions/2026-12-19-hosted-devnet-chain-holds-the-diversifi-world.md`.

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

Then open `http://100.68.115.70:5181/vaults`, which opens the USD Prime vault's page (`vaults.md`, "Routes and navigation").
Port 5181 sits above the ports the v2 devnet's `devnet.sh` serves on, 5176 to 5180.
On the laptop that hosts the USD Prime devnet this server already runs, as the systemd user service `v1-interface-devnet-site` on port 5181 from its own copy of the app (`systemctl --user cat v1-interface-devnet-site` shows where); restart that service rather than starting a second server, which `--strictPort` refuses.
Its start script passes the world's records only when the chain holds the world's reserve manager at that start, so on a chain without the world the site opens on the notice rather than on a DFiUSD screen whose reads all fail.
`rebuild-chain.sh` beside that start script runs this repository's `scripts/devnet-chain.sh` on the chain at 127.0.0.1:8555, `reset` when one answers and `up` when none does (nothing keeps that chain running across a reboot), then restarts the site and the USD Prime devnet indexer (`dfi-indexer-usd-prime-devnet`).

- The page reaches the chain only through the address it was opened at: `envVar.localRpcUrl` (`src/constants/environment.ts`) reads a path on the page's own origin, and the dev server forwards that path to `DEV_SERVER_CHAIN_RPC` (`chainRpcForwarding`, `vite.config.ts`).
  So the chain can listen on 127.0.0.1 alone, as `scripts/devnet-chain.sh` and dfi-vaults' `script/usd-prime-devnet.sh` start it, and the same server works from this computer (localhost) and from the Tailscale address.
- The dev server forwards the path only for peers on this computer (127.0.0.0/8, ::1) or on Tailscale (100.64.0.0/10, fd7a:115c:a1e0::/48), `CHAIN_RPC_PEERS` in `vite.config.ts`; any other peer, such as a device on the same Wi-Fi without Tailscale or this computer opening its own Wi-Fi address, gets the page and a 404 from the path, so the vault page says the vault did not answer.
  A peer it does answer reaches every RPC method of the chain, signing as anvil's unlocked accounts included.
- A dev server whose `VITE_LOCAL_RPC_URL` is a path and that has no `DEV_SERVER_CHAIN_RPC` refuses to start; `vite preview` forwards the same way, and a production build has nothing to forward it.
- An absolute `VITE_LOCAL_RPC_URL`, such as the browser tests' `http://127.0.0.1:8591`, is read as it is, and then has to be reachable from the device that opens the page.
- Vite answers any IP address as the host; a host name other than localhost needs `DEV_SERVER_ALLOWED_HOSTS` (`vite.config.ts`), which the browser tests use.

## Plain http

A page on a plain-http address other than localhost, such as the Tailscale address, is not a secure context, so `crypto.randomUUID` is undefined there.
The vault page and the devnet wallet use none of the secure-context features; the mint, burn and swap toasts take their ids from a counter (`newTransactionToastId`, `src/lib/transactionToastId.ts`) instead of `crypto.randomUUID`, as in v2-interface.
`browser-e2e/usdPrime.devnetWallet.spec.ts` runs on such a page (`PLAIN_HTTP_HOST`, `devnet.test` mapped to this computer), reaching the chain only through the site (`SITE_CHAIN_RPC_PATH`, with the chain's own port refused, as from a phone), and checks `isSecureContext` is false and `crypto.randomUUID` is undefined before it connects, requests a whitelisted deposit and claims it.

## A network without a reserve manager

Decided in: `docs/decisions/2026-12-09-app-screen-says-when-dfiusd-is-not-on-the-network.md`, `docs/decisions/2026-12-10-dfiusd-section-on-the-devnet-through-the-v2-reserve-manager.md`.

- `RESERVE_MANAGER_AVAILABLE` (`src/constants/contracts.ts`) is false where `RESERVE_MANAGER_ADDRESS` is the zero address, today only a local-chain build without the devnet's deployment record (`VITE_LOCAL_DEPLOYMENT`, `dfiusd.md`), such as the browser tests' private chain.
- There the DFiUSD section is not shown (`shell.md`, "The section config"), and `/` renders `PoolNotOnChain` (`src/design/PoolNotOnChain.tsx`, test id `dfiusd-not-on-chain`): "DFiUSD is not on this network.", and "go to USD Prime →" (the USD Prime vault's page) when the network lists it, in the app shell, instead of `AppScreen`, whose reading hooks are then never mounted; `/dfiusd` is not a page there.
