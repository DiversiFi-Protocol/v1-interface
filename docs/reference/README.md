# Reference index

The global reference is [docs/app.md](../app.md).
Each entry names a topic's file, its scope, the code symbols it covers, its status, the decisions it depends on and its anchor in the global reference.
Each topic file opens by stating what it owns and linking back to that anchor.
Plain version: find the topic here, then read its detail file.

- [Vaults](vaults.md): the vault list and its per-network config (`VAULT_KINDS`, `VaultEntry`, `parseVaultList`, `VAULTS_BY_PUBLIC_CHAIN`, `LISTED_VAULTS`, `VAULTS_SECTION_SHOWN`, `VITE_LOCAL_VAULTS`, `VAULT_ADAPTERS`), the routes and the menu entry (`PageRoutes.Vaults`, `vaultPagePath`), the USD Prime depositor page (`readUsdPrimeState`, `readVaultOverview`, `measureYearlyRate`, `useVaultSnapshot`, `useUsdPrimeFeeQuote`, `waitingPosition`, `useVaultTransaction`, `stepOf`, `VAULT_REFUSAL_SENTENCE`, `vaultFailureMessage`, `defaultMaxFee`, `screenersVerified`, `usdPrimeWithdrawal`, `UsdPrimeVaultActions`), the other vault kinds (`erc4626`, `erc7540`, `queued-withdrawal`, `InstantVaultActions`, `RequestVaultActions`, `QueuedWithdrawalActions`, `useVaultFlow`, `useVaultQuote`, `kindSteps`, `queueTiming`, `logScan`), the request list (`REQUESTS_SHOWN`, `depositRequestsOf`, `redeemRequestsOf`, `requestsOf`), the browser end-to-end tests (`scripts/usd-prime-e2e-chain.sh`, `playwright.config.ts`, `browser-e2e/`, `onSnapshot`, `openConnected`), the ABI sync (`scripts/sync-usd-prime-abis.mjs`) and the Cloudflare deploy settings (`preview_urls`, `workers_dev`).
  Status: implemented against dfi-vaults `d8c1124a`; mainnet and Sepolia list no vaults yet.
  Decisions: `2026-12-09-vaults-section-hidden-while-the-list-is-empty.md`, `2026-12-09-usd-prime-depositor-page-ported-from-v2.md`, `2026-12-09-vault-requests-read-from-the-contracts.md`, `2026-12-09-local-vault-list-fixed-at-build.md`, `2026-12-10-other-vault-kinds-ported-from-v2.md`.
  Global reference: [The Vaults section](../app.md#the-vaults-section), [The USD Prime depositor page](../app.md#the-usd-prime-depositor-page), [Testing](../app.md#testing).
- [The app shell and its sections](shell.md): the one frame every page renders in (`AppShell`, `NARROW_SCREEN_QUERY`, `useOnWalletButtonDisconnect`, `WalletButtonDisconnectContext`), the section config (`APP_SECTIONS`, `AppSection`, `SHOWN_SECTIONS`, `LANDING_IN_A_SECTION`, `PageRoutes.Reserves`), the routes built from it (`src/App.tsx`, `NotFound`), the Account section (`Account`, `VaultPositionRow`, `describeWalletPosition`) and the shell's browser tests (`browser-e2e/appShell.spec.ts`, `browser-e2e/appShell.mainnetBuild.spec.ts`).
  Status: implemented; sections Reserves, Vaults and Account.
  Decisions: `2026-12-09-one-app-shell-with-a-section-config.md`, `2026-12-09-vaults-section-hidden-while-the-list-is-empty.md`, `2026-12-09-app-screen-says-when-dfiusd-is-not-on-the-network.md`.
  Global reference: [The app shell and its sections](../app.md#the-app-shell-and-its-sections).
- [The devnet build](devnet.md): the devnet wallet (`devnetWallet`, `devnetWalletConnectors`, `devnetWalletEnabled`, `DevnetWalletPicker`, `DEVNET_WALLET_IN_BUILD`, `DEVNET_WALLET_LABELS`, `VITE_DEVNET_WALLET`, `VITE_DEVNET_WALLET_LABELS`, `initialChainId`), serving a devnet to other devices (`DEV_SERVER_ALLOWED_HOSTS`), plain http (`newTransactionToastId`, `PLAIN_HTTP_HOST`) and the app screen without the DFiUSD pool (`DFIUSD_POOL_ON_CHAIN`, `PoolNotOnChain`).
  Status: implemented; offered on devnet builds only.
  Decisions: `2026-12-09-devnet-wallet-in-devnet-builds-only.md`, `2026-12-09-app-screen-says-when-dfiusd-is-not-on-the-network.md`.
  Global reference: [The devnet build](../app.md#the-devnet-build).
- [Rejected proposals](rejected-proposals.md): one line per design ruled against, with the record that ruled it out.
