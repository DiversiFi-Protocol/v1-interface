# [The country check](../country-check.md)

Scope: the places nobody may transact from (`UNAUTHORIZED_JURISDICTIONS`), the Worker's answer on each page and in each header (`data-transacting`, `X-DFI-Transacting`), the setting that turns it off (`BYPASS_GEOLOCATION_CHECK`), what the app does with the answer (`jurisdictionStanding`, `askJurisdictionAgain`, `useJurisdictionStanding`, `JurisdictionBanner`, `--banner-height`, `PlaceRefusedButton`, `PlaceRefusal`, `placeRefusalIn`, the place rule in `TRANSACTING_RULES`), its browser tests (`pnpm test:worker`, `playwright.worker.config.ts`, `browser-e2e/countryCheck.worker.spec.ts`, `browser-e2e/jurisdictionBanner.worker.spec.ts`, `browser-e2e/transacting.jurisdiction.spec.ts`, `browser-e2e/uncheckedLocation.mainnetBuild.spec.ts`, `browser-e2e/visitor.ts`, `placeVisitor`, `WORKER_BUILD_DIR`, `JURISDICTION_BUILD_DIR`).

Status: implemented; on for app.diversifi.tech, off for testnet.diversifi.tech.

Decisions: `2026-12-27-unauthorized-jurisdictions-view-under-a-banner.md`.

Global reference: [The country check](../../app.md#the-country-check).
