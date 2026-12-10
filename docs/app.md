# The DiversiFi app (v1-interface)

This is the global reference document: the summary tier, written to be read end to end.
Each section ends with a "Detail:" line naming the file in `docs/reference/` that carries its exact rules, and a "Decided in:" line naming the records in `docs/decisions/` that hold the reasoning.
Only the parts documented in this structure so far are covered here; `CLAUDE.md` describes the stack, the source tree and the conventions of the rest.

Plain version: this is the main explanation of the app.
Each part says which detail file to open next, and which file explains why it was built that way.

## What the app is

The app served at app.diversifi.tech: swap, mint and redeem DFiUSD against the reserve, and, on a network that lists any, the Vaults section.
It is a React app on Vite, served by a Cloudflare Worker that adds a country check in front of the static files.
Every push to `main` deploys production; every other branch gets a preview URL behind Cloudflare Access.

Plain version: this is the website where people trade DFiUSD and, once vaults launch, put money into them.

Detail: `docs/reference/vaults.md`, "Deploys and previews".

## The Vaults section

A section of vault products beside DFiUSD, each read from the chain and listed by a per-network config of reviewed entries.
Today it has one kind, `usd-prime`, the USD Prime Vault from dfi-vaults; each kind has one adapter, so a new kind is one more adapter, never code for one vault.
The section exists only on a network whose list is not empty: with an empty list there is no nav entry in any layout and no route, so the app never shows an empty Vaults page.
Mainnet and Sepolia list nothing yet; the local chain reads its list from the build's environment.

Plain version: a page of vaults you can put money in.
It only appears once at least one vault is listed for the network the app runs on.

Detail: `docs/reference/vaults.md`, "The vault list" and "Routes and navigation".
Decided in: `docs/decisions/2026-12-09-vaults-section-hidden-while-the-list-is-empty.md`, `docs/decisions/2026-12-09-local-vault-list-fixed-at-build.md`.

## The USD Prime depositor page

The vault's page carries the depositor side of the USD Prime Vault, ported from v2-interface's reviewed page with the same rules, words and checks: the position and vault figures read from the chain at one block, deposit and withdrawal requests with the expected fee and the most the wallet accepts in fees, cancel where the contracts allow it, the waiting and frozen states, and the claims.
A whitelisted wallet requests at the core vault; every other wallet goes through the deposit or withdrawal screening contract, and the page first checks on chain that each screener's `core()` is this vault and that the vault whitelists it.
The wallet's requests are listed from the contracts' own per-wallet request lists, so the page needs no indexer; there is no vault-wide activity history.
There are no operator, admin or borrower controls and no devnet tools beyond the devnet wallet below.

Plain version: you ask to put money in or take it out, the page shows what it will cost and the most you agreed to pay, and you collect what you are owed once DiversiFi has processed the request.

Detail: `docs/reference/vaults.md`, "The USD Prime page" and "Requests and their history".
Decided in: `docs/decisions/2026-12-09-usd-prime-depositor-page-ported-from-v2.md`, `docs/decisions/2026-12-09-vault-requests-read-from-the-contracts.md`.

## The devnet build

A build for the local chain (31337) can be served to a phone or a laptop with no wallet extension, on any address that device reaches, such as the Tailscale address.
With `VITE_DEVNET_WALLET=true` it offers a devnet wallet, ported from v2-interface: it holds no key, forwards signing to anvil's unlocked default accounts, refuses everything unless the RPC answers chain 31337, and a menu in the corner picks the account by its role.
The gate is fixed when the app is built, so a mainnet or Sepolia build never offers it and its bundle holds none of its code.
The local chain has no DFiUSD pool, so the swap, mint and redeem screen says DFiUSD is not on this network and points to the vaults instead.

Plain version: on the test network, the app can offer a pretend wallet with test accounts that the test network signs for, so it can be used from a phone.
The real website is built without it.

Detail: `docs/reference/devnet.md`, "The devnet wallet", "Serving a devnet to other devices", "Plain http" and "A network without the DFiUSD pool".
Decided in: `docs/decisions/2026-12-09-devnet-wallet-in-devnet-builds-only.md`, `docs/decisions/2026-12-09-app-screen-says-when-dfiusd-is-not-on-the-network.md`.

## Testing

The app is tested end to end in a real browser against a private anvil chain on which dfi-vaults' own deploy and devnet scripts put the real USD Prime contracts, with the operator's side played from the test.
There are no unit or integration tests.

Plain version: the tests open the app in a browser and use it like a person would, on a test blockchain of their own.

Detail: `docs/reference/vaults.md`, "Browser end-to-end tests"; the devnet wallet's own checks are in `docs/reference/devnet.md`.
