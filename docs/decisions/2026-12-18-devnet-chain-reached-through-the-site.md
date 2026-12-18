# A devnet served to other devices reaches its chain through the site's own address

Status: decided.
Decided by the agent fixing the hosted devnet, 2026-12-18, after Stephen reported that the hosted devnet's USD Prime Vault pages did not load.
Stephen chose the same day, when a review asked, that the forwarded chain answers only this computer and Tailscale devices.
It changes how `docs/decisions/2026-12-09-devnet-wallet-in-devnet-builds-only.md` expected the RPC to be reached ("as long as the RPC is reachable from that device too"); that decision itself stands.

## Question

The devnet's app is served on this computer's Tailscale address so a phone or another computer can open it.
The page reads the chain and sends the devnet wallet's requests to `VITE_LOCAL_RPC_URL`.
How should that address be given, so the page reaches the chain from whichever device opened it?

## Context

The hosted devnet was served with `VITE_LOCAL_RPC_URL=http://127.0.0.1:8555`, the chain as this computer reaches it, and dfi-vaults' `script/usd-prime-devnet.sh` starts its anvil listening on 127.0.0.1 alone.
From a phone, 127.0.0.1 is the phone itself, so the vault page showed "This vault did not answer" and the devnet wallet could not connect.
The way written down before, the chain's Tailscale address with anvil listening on every address, needs whoever serves the devnet to start the chain differently from dfi-vaults' own script, and bakes one address into the app.

## Decision

`VITE_LOCAL_RPC_URL` may be a path, such as `/chain-rpc`.
The app reads a path on the address the page was opened at (`envVar.localRpcUrl`), and the dev server, given `DEV_SERVER_CHAIN_RPC` (the chain as this computer reaches it), forwards that path to the chain (`vite.config.ts`).
A dev server told to serve a path with no chain to forward it to refuses to start.
It forwards the path only for peers on this computer or on Tailscale (`CHAIN_RPC_PEERS`: 127.0.0.0/8, ::1, 100.64.0.0/10 and fd7a:115c:a1e0::/48); any other peer gets a 404 from the path, and still gets the page.
An absolute `VITE_LOCAL_RPC_URL` works as before.

## Reasoning

- The page only ever talks to the address it was opened at, so it works the same from this computer and from any IP address of the machine, such as the Tailscale address or its local network address, with nothing rebuilt.
  A host name other than localhost, such as the machine's Tailscale name, also needs `DEV_SERVER_ALLOWED_HOSTS`, as every page of the site does.
- The chain signs as anvil's unlocked accounts for whoever asks, so a site served on every address would offer it on every network the computer joins; limiting the forwarded peers to this computer and the tailnet keeps the phone and the laptop working and gives up only devices that reach the computer without Tailscale.
- The chain keeps listening on this computer alone, as dfi-vaults' script starts it, so no second port has to be reachable.
- The requests are same-origin, so no cross-origin rules apply.

## Alternatives considered

- The chain's Tailscale address in `VITE_LOCAL_RPC_URL`, with anvil started on every address: rejected, because it needs the chain started outside dfi-vaults' own script and a second port reachable, and breaks the page whenever it is opened at another address or the Tailscale link is down.
  With anvil on every address, it would also offer the chain on every network the computer joins.
- Forwarding the path to every peer that reaches the site: rejected by Stephen, because any device on the same Wi-Fi or any other network the computer joins could then sign as anvil's accounts, reset the chain or have anvil fetch from addresses it names.
- Serving the site on the Tailscale address alone: rejected by Stephen, because the localhost links on this computer would stop working.
- Always forwarding the chain through every dev server: rejected, because the browser tests read the chain's own address on purpose and the change would reach every way the app is served.

## Consequences

Serving a devnet to other devices takes two settings, `VITE_LOCAL_RPC_URL=/chain-rpc` and `DEV_SERVER_CHAIN_RPC`, written down in `docs/reference/devnet.md`, "Serving a devnet to other devices".
The browser tests' devnet-wallet project serves its chain this way and refuses the chain's own port, as a phone would.
A production build has no dev server, so a path there reaches nothing; only the dev server and `vite preview` forward it.
A device that reaches the site without Tailscale, such as one on the same Wi-Fi, opens the page but cannot read the chain; so does this computer when it opens the site at its own local network address rather than localhost.
Every peer the path does answer reaches every RPC method of the chain, signing as anvil's unlocked accounts included, which is accepted for a test chain that holds no real money.

Plain version: the phone asks the website for the blockchain's answers, and the website asks the blockchain on the phone's behalf.
So the phone never needs to reach the blockchain itself, which it could not do before.
The website only does this for this computer and for devices on Stephen's Tailscale network.
