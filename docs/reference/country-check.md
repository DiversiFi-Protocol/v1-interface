# The country check

> **This file owns:** the Cloudflare Worker in front of the app (`worker/index.ts`), the places nobody may transact from, what the Worker says about a visitor and where, the sites it is on for, what the app does with the answer (the banner, the rule that refuses to send, the words on the buttons), what the check cannot do, its browser tests (`pnpm test:worker` and the `jurisdiction` project) and where the Wrangler they run is pinned.
>
> **This file does NOT own:** how and when the sites deploy (`vaults.md`, "Deploys and previews"), the audit of the pinned Wrangler (`dependencies.md`), the frame the banner sits above (`shell.md`), the forms that send (`vaults.md`, `dfiusd.md`), or the reasoning, which the decision record holds.
>
> **If you find a claim in this file's scope stated somewhere else, the other copy is the one to change.**

Tier-1 anchor: `docs/app.md`, "The country check".

Decided in: `docs/decisions/2026-12-27-unauthorized-jurisdictions-view-under-a-banner.md`.

## What the Worker says

- It serves the built app to everyone and refuses nobody.
- `UNAUTHORIZED_JURISDICTIONS` is the Prohibited Jurisdictions of the General Terms that Cloudflare can tell apart: 39 places in 40 codes, since Crimea has two.
  An entry is a country, or a country and its region, matched against `request.cf.country` and `request.cf.regionCode`.
  Changing the list in the terms means changing this one with it; a test compares the two.
- The answer is one word, `allowed` or `blocked`, in the `X-DFI-Transacting` header of every answer and, on every page, in `data-transacting` on the `html` element.
- A page goes out with `Cache-Control: no-store` and no `ETag`, and a browser's question whether its kept copy is still current is not passed on, so an answer for one place is never shown in another.
  Fonts and pictures keep their caching.
- Files under `/assets/` are served without the Worker (`run_worker_first`), so they do not count toward Cloudflare's daily limit on requests to a Worker.
  A missing file there comes back as the app's page without the mark, where nothing can be sent.

## Where the check is on

| Site                   | Settings                 | `BYPASS_GEOLOCATION_CHECK` | What a visitor is told          |
| ---------------------- | ------------------------ | -------------------------- | ------------------------------- |
| app.diversifi.tech     | `wrangler.mainnet.jsonc` | `"false"`                  | `allowed` or `blocked` by place |
| testnet.diversifi.tech | `wrangler.testnet.jsonc` | `"true"`                   | `allowed`, everyone             |

- Preview addresses are built from `wrangler.mainnet.jsonc`, so the check is on there too, behind Cloudflare Access.
- `pnpm dev` and `vite preview` have no Worker, so nothing marks their pages.
  A local chain (31337), the hosted devnet included, has no check and transacts; a page for Ethereum or Sepolia served this way cannot.

## What the app does with it

- `src/lib/transacting/jurisdiction.ts` reads the mark: `allowed`, `blocked`, or `unchecked` where there is none.
  `askJurisdictionAgain` asks the site with a `HEAD` request for `/terms-version.json`, never kept by a cache, reads the header and puts the newest answer on the `html` element, so the whole app follows it.
  No answer within 10 seconds is `unchecked`.
- **The rule.**
  It is the second of `TRANSACTING_RULES` (`src/lib/transacting/refusals.ts`), after the high-risk wallet: the mark at rest, and the site's new answer before each request to the wallet, approvals included.
  `blocked` refuses with `unauthorized-jurisdiction`, and `unchecked` with `unchecked-location`.
  Every send meets it, because `useTransactingWallet` is the only way to a wallet that can send, which a lint rule holds.
- **The banner** (`src/design/JurisdictionBanner.tsx`), only where the answer is `blocked`: "you are accessing this app from an unauthorized jurisdiction", across the top of every page, the terms included, and in view while the page scrolls.
  Its info icon says what is off.
  `--banner-height`, set from the mark, moves the page and everything the shell keeps in view below it: 44px, and 60px where the window is too narrow for one line.
  `data-nosnippet` keeps it out of search results.
- **The buttons.**
  A form's main button is off and says "Unavailable in your jurisdiction", or "We could not check your location" beside a Reload button (`src/design/PlaceRefusedButton.tsx`), and the form leaves out its other reasons a button is off and its offer to switch the network.
  Small buttons in a row, such as Claim and Cancel, keep their label and are off.
  The DFiUSD screen without a wallet says "connect a wallet to see your balance."
- An answer that changes between two steps stops the second: the form says it was not sent, and what was already sent, such as an approval, stands.

Plain version: the website tells each page whether its visitor is somewhere they may use the app.
If not, a strip across the top says so and every button that moves money is off.
The page asks the website again before each request to the wallet, and if the website does not answer, nothing is sent.

## What it cannot do

- It goes by the internet address and works only in the app: a VPN, a changed copy of the page or a call to the contracts themselves gets around it.
- Cloudflare has no code for Northern Cyprus or South Ossetia, so visitors there count as Cyprus and Georgia, and it places Somaliland in Somalia.
- Where Cloudflare knows the country and not the region, a visitor in Crimea, Donetsk, Luhansk or Abkhazia counts as in Ukraine or Georgia.
- A visitor whose country Cloudflare does not know, or who comes through Tor (`T1`), may transact.

## Browser end-to-end tests

- `pnpm test:worker` (`playwright.worker.config.ts`) installs the pinned Wrangler, makes the mainnet build in `node_modules/.e2e-worker-build` and serves it with `wrangler dev` and `wrangler.mainnet.jsonc` on port 5201 (`E2E_WORKER_PORT`), and testnet's settings on the port after it.
  It needs no chain, no Cloudflare sign-in, and Node.js 22.19 or newer, which Wrangler asks for.
  - `browser-e2e/countryCheck.worker.spec.ts` covers: the mark, the header and the caching of the app's pages for every unauthorized place and for places that are not, the rest of Ukraine and Georgia included; the list against the General Terms and the Mint User Agreement; a page kept from before the pages were marked, replaced; every built file byte for byte from an allowed and an unauthorized place; a font not sent twice; and testnet marking everyone allowed.
  - `browser-e2e/jurisdictionBanner.worker.spec.ts` covers the banner on a desktop and a phone: above every page and in view at its end, with nothing under it; its info icon; no banner and no gap from an allowed place; the phone's menu below it; an old `/blocked` link; and a visitor who travels between pages.
- `browser-e2e/transacting.jurisdiction.spec.ts` (`pnpm test:browser`, the `jurisdiction` project) serves a build for the test chain through the same Worker and settings, with a connected wallet: every form and row button of the DFiUSD page, the USD Prime page and an `erc4626` vault's page, off from the United States with the wallet asked for nothing, and sending from Germany; the forms and the prompt without a wallet; a wallet on another network; a visitor who moves while the page is open, before the first press and between an approval and the transaction after it; and the site not answering.
- `browser-e2e/uncheckedLocation.mainnetBuild.spec.ts` covers the mainnet build served with no Worker: nothing can be sent, and the button says why.
- `browser-e2e/visitor.ts` places the visitor with Wrangler's `MF-CF-Blob` header, which only its local server reads.
  A request without it comes from the United States.
- No test drives the claim button of an `erc7540` or `queued-withdrawal` vault, since no such vault is on the test chain; it takes its wallet the same way.

## The pinned Wrangler

- It stays until the site moves to workerd, which is decided and not built yet.
  Decided in: `docs/decisions/2026-12-26-the-site-moves-from-wrangler-to-workerd.md`.
- `browser-e2e/wrangler/package.json` pins `wrangler` 4.176.2 and its lockfile pins the 83 packages it installs.
  It runs only in the tests; what was checked before it was used is in `dependencies.md`, "wrangler 4.176.2".
