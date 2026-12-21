# The devnet wallet is offered in devnet builds only

Status: decided.
Decided by Stephen, 2026-12-09, in the brief for the devnet wallet in v1-interface.
It narrows `2026-12-09-usd-prime-depositor-page-ported-from-v2.md`, which left v2's devnet wallet picker out: the wallet now comes over, for devnet builds only, and every operator, admin, borrower and other devnet tool stays out.

## Question

Stephen wants to use the Vaults section on a local devnet from a phone, or from a laptop with no wallet extension, with the app served on the Tailscale address.
How does such a device get a wallet, without that wallet ever reaching the public app?

## Decision

Port v2-interface's devnet wallet (`src/devnet/`, also copied into usd-prime-app), with its rules:

- It is offered only by a build for chain 31337 with `VITE_DEVNET_WALLET=true`, and never by a build in the mainnet or testnet mode, whatever its environment says.
- It refuses every request when the RPC the app reads does not answer chain id 31337.
- It holds no key: it forwards signing to anvil's unlocked default accounts.
- `VITE_DEVNET_WALLET_LABELS` names the accounts' roles, and a menu in the corner of every page picks the account.

The gate is a value Vite writes into the bundle as a literal (`DEVNET_WALLET_IN_BUILD`), and the wallet's state is built on first use, so every other build drops its code altogether; a browser test checks the mainnet bundle holds no trace of it.

## Reasoning

The same wallet already serves the depositor page in v2-interface and usd-prime-app, so porting it keeps one reviewed design.
A wallet that only forwards to anvil holds no secret, so the page still never holds a key.
Gating on values fixed at build time, rather than on anything read while the app runs, means the public bundle cannot be talked into offering it, and leaving the code out of that bundle means a reviewer of the public app never has to reason about it.

## Alternatives considered

- Keeping the devnet wallet out, as first decided: rejected by Stephen, because a phone has no wallet extension that knows the devnet.
- A gate read at run time, as v2's `envVar.chainId` check is: rejected, because the bundler cannot drop code behind it, so the public bundle would carry the wallet.
- An EIP-6963 announcement instead of a wagmi connector: rejected for v2's reason, that wagmi drops an announcement made before its stored state is restored and one made later misses its reconnect, which would disconnect the wallet on every reload.

## Consequences

A devnet served on any address works from any device that can reach it, as long as the RPC is reachable from that device too (`docs/reference/devnet.md`).
ConnectKit connects wallets straight onto the app's network, since the devnet wallet refuses a switch to mainnet; on a mainnet build that network already was ConnectKit's first.

Plain version: when the app runs on the test network, it can offer a pretend wallet whose test accounts the test network itself signs for.
The real website is built without any of that code, so it can never offer it.
