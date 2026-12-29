# [Dependencies](../dependencies.md)

Scope: the audit record of pinned dependencies (`vite`, `react-router-dom`, `postcss`, `wagmi`, and the `workerd` some browser tests run), the packages forced past an advisory (`pnpm.overrides`, `patches/query-string@7.1.3.patch`, `patches/@walletconnect__universal-provider@2.19.2.patch`), the pnpm version they need (`packageManager`), the advisories that remain, and the oldest iPhone version the styles are kept working for (`browserslist`).

Status: those five and every forced package pinned and recorded with what was checked; the other direct dependencies are not recorded yet.

Decisions: `2026-12-26-the-site-moves-from-wrangler-to-workerd.md`.

Global reference: [Dependencies](../../app.md#dependencies).
