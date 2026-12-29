# [The devnet build](../devnet.md)

Scope: the devnet wallet (`devnetWallet`, `devnetWalletConnectors`, `devnetWalletEnabled`, `DevnetWalletPicker`, `DEVNET_WALLET_IN_BUILD`, `DEVNET_WALLET_LABELS`, `VITE_DEVNET_WALLET`, `VITE_DEVNET_WALLET_LABELS`, `initialChainId`), the devnet chain with the saved DiversiFi world and USD Prime (`scripts/devnet-chain.sh`, `DEVNET_CHAIN_RPC`, its accounts' test coins), the hosted site on the USD Prime devnet's chain (`dfi-devnet-usd-prime`, `v1-interface-devnet-site`), serving a devnet to other devices and reaching its chain through the site (`DEV_SERVER_ALLOWED_HOSTS`, `DEV_SERVER_CHAIN_RPC`, `chainRpcForwarding`, `CHAIN_RPC_PEERS`, `envVar.localRpcUrl`, `SITE_CHAIN_RPC_PATH`), plain http (`newTransactionToastId`, `PLAIN_HTTP_HOST`) and the app screen without a reserve manager (`RESERVE_MANAGER_AVAILABLE`, `PoolNotOnChain`).

Status: implemented; offered on devnet builds only.

Decisions: `2026-12-09-devnet-wallet-in-devnet-builds-only.md`, `2026-12-09-app-screen-says-when-dfiusd-is-not-on-the-network.md`, `2026-12-10-dfiusd-section-on-the-devnet-through-the-v2-reserve-manager.md`, `2026-12-18-devnet-chain-reached-through-the-site.md`, `2026-12-19-hosted-devnet-chain-holds-the-diversifi-world.md`, `2026-12-20-hosted-devnet-site-reads-the-usd-prime-devnets-chain.md`.

Global reference: [The devnet build](../../app.md#the-devnet-build).
