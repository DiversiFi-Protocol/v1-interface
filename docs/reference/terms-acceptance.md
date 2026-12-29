# Accepting the terms before transacting

> **This file owns:** the one way the app takes a wallet that can send (`useTransactingWallet`), the ordered rules an account must pass, the versions of the terms and how a new one is recorded, the message an account signs, how the app asks the signed-terms service and what the browser remembers, the window that asks for the signature, `/terms-version.json`, and the browser tests of all of it.
>
> **This file does NOT own:** the signed-terms service itself, its check of a signature and its records (dfi-indexer, `docs/reference/terms.md`), what the terms pages say and where they are served (`shell.md`, "Routes"), the forms that send (`vaults.md`, `dfiusd.md`), or the reasoning, which the decision record holds.
>
> **If you find a claim in this file's scope stated somewhere else, the other copy is the one to change.**

Tier-1 anchor: `docs/app.md`, "Accepting the terms before transacting".

Decided in: `docs/decisions/2026-12-26-accounts-sign-the-terms-before-they-transact.md`.

## The wallet that can send

- `useTransactingWallet` (`src/hooks/useTransactingWallet.ts`) is the only way to a wallet that can sign or send.
  It gives `isWalletReady`, for a button's disabled state; `refusal`, the reason an account is refused where the page knows it without asking; and `requestWallet()`, which answers with a wallet, or with nothing when the account was refused.
- A lint rule (`eslint.config.js`, `no-restricted-imports`) fails any other file under `src/` that imports wagmi's or viem's own ways to a wallet, a signature or a transaction.
- A caller holds no rule and words no reason of its own.
  The vault forms call it through `useVaultFlow`, and the DFiUSD screen through its step runner; without a wallet both go back to how they stood before the press.
- The rules are one ordered list, `TRANSACTING_RULES` (`src/lib/transacting/refusals.ts`): a high-risk wallet, then terms not signed.
  The first rule that refuses gives the reason and no later one is asked, so an account refused for good is never asked to sign.
  A rule has `atRest`, what the page knows already, and `beforeSend`, asked again before every send.
- The wallet handed out (`checkedWallet`, `src/lib/transacting/checkedWallet.ts`) asks the whole list again before each request it passes on, except naming or changing the network, so an approval and the transaction after it are each checked.
  A refusal there is a `TransactingRefusedError`: the wallet never saw the request, so the form says it was not sent and never that it may have been.
- A wallet the screening oracle flags (`ComplianceProvider`) stays refused for the life of the page (`highRiskAccounts.ts`), so a flow that was running when it was disconnected sends nothing more.

Plain version: every button that moves money asks one place for the wallet, and that place checks the account each time.

## The versions of the terms

- `src/terms/signedDocuments.ts` lists the documents an account signs: the General Terms and each product's terms, not the Privacy Notice.
- Each version is two files in `src/terms/versions/`: the exact text (`.txt`) and its name, documents, dates and SHA-256 (`.json`), the message's fingerprint.
  `sha256sum` on the text gives the fingerprint again without this app's code.
  `src/terms/currentVersion.ts` names the one the app asks accounts to sign.
- `pnpm terms:check`, part of `pnpm lint` and of every build, renders the pages and fails when their words are not the current version's, or when a saved version was edited.
- **Changing a signed page:** edit it with its "Last updated" date, then `pnpm terms:record "January 2027"`, or `"January 2027 (2)"` for a second version in one month, the only names the service takes.
  Commit the two new files with the page.
  Once deployed, every account signs again before its next transaction.
  A recorded version stays as it is from the moment it is live, because accounts signed its fingerprint; one that was never live can be deleted and recorded again under its name.
- How the text is made (`wordsOf`, `scripts/termsVersion.ts`): each document's address, then its words with a line for each heading, paragraph and list item, and the address after each link.
  Styles and markup are not in it, so restyling a page needs no new version.

Plain version: each edition of the terms is saved word for word, and a change that forgets to save a new edition cannot be published.

## The message

`termsMessage` (`src/lib/terms/termsMessage.ts`) builds the text dfi-indexer's `docs/reference/terms.md` defines, byte for byte; any other text is refused by the service.
The link in it is app.diversifi.tech's on every copy of the site.

## Where an account stands

`termsStandingOf` (`src/lib/terms/termsStanding.ts`) answers before each send, in this order:

1. A build for the local chain without a service address: accepted, nothing asked.
2. `/terms-version.json`, read from the site and never from a cache (`siteVersion.ts`): another fingerprint than this tab's is `newer-version`.
3. The browser's own record, one local storage key for each version and account (`dfi-terms-accepted:<fingerprint>:<account>`): accepted, without asking the service.
4. The service (`termsService.ts`, `GET /v1/acceptances/<fingerprint>/<account>`): `accepted`, which the browser then remembers, or `not-accepted`.

A request that fails or takes over 10 seconds (`timeLimit`) makes the answer `unconfirmed`, and nothing is sent.

## The window

`TermsWindow` (`src/design/TermsWindow.tsx`), once in the app's frame, opened by the hook through `src/lib/transacting/termsRequest.ts`:

| Standing        | Heading                           | Button                                          |
| --------------- | --------------------------------- | ----------------------------------------------- |
| `not-accepted`  | Accept the terms to continue      | Sign message, under the exact text to be signed |
| `newer-version` | The terms have changed            | Reload                                          |
| `unconfirmed`   | Can’t confirm the terms right now | Try again                                       |

- Not now and Escape close it; a press beside it does not, since that is easy to do on the way back from a wallet.
- After a signature is saved the window closes, "Terms accepted" shows, and the form is as it was: the person presses their button again.
- A signature the service could not save is kept while the window is open, so the next press saves it without asking the wallet again.
- A signature that arrives after the window was closed is still saved.
- For a Safe, "Check your wallet" stays until enough owners have signed.
  If the page is closed meanwhile, an owner presses Sign message again once the others have signed, and the Safe hands back the finished signature.

## The version the site serves

- Every build writes `/terms-version.json`, `{"version": "December 2026", "fingerprint": "<64 lowercase hex>"}` (`termsVersion`, `scripts/termsVersion.ts`); the dev server answers it too.
- The Worker (`worker/index.ts`) answers it to visitors of every country, to any site (`Access-Control-Allow-Origin: *`) and never to be kept (`Cache-Control: no-store`), because the vault operator's dashboards read it from their own address.

## Settings

- `VITE_TERMS_SERVICE_URL`: the service's address, set in `.env.mainnet` and `.env.testnet`.
  A build for a public chain fails without a web address there.
  A build for the local chain may leave it out, and then asks for no signature; the `terms` browser tests set it.

## Browser end-to-end tests

The `terms` project (`*.terms.spec.ts`) runs the app against dfi-indexer's own terms service (`browser-e2e/termsService.ts`), and a 2 of 3 Safe with the code Safe 1.4.1 has on Ethereum (`browser-e2e/safe.ts`, `browser-e2e/recordings/safe.json`).
The service saves to `versitygw`, an S3 server in Cloudflare R2's place, which Nix brings in the version dfi-indexer's `flake.lock` pins.

- `browser-e2e/termsAcceptance.terms.spec.ts`: a first signature, its exact text and what the service saved; a Safe whose owners sign on different days; a declined signature; a Safe's signature with too few owners; a new version in an open tab; terms that change between an approval and its deposit; a wallet found to be high risk between the two; the service down, for an unknown account and for a remembered one; a signature that could not be saved because the storage did not answer; an account that signed in another browser; a browser without `AbortSignal.timeout`; and every page readable without signing.
- `browser-e2e/termsEverySend.terms.spec.ts`: each kind of transaction this chain has, from an unsigned account: the window opens and the wallet is asked to send nothing, and once signed the same press reaches the wallet.
  The `erc7540` and `queued-withdrawal` kinds have no vault on this chain, and DiversiFi's savings vault, its one `erc4626` vault, refuses every withdrawal but one in kind (`WithdrawDisabled`).
  Those send through the same `useVaultFlow`.
- `browser-e2e/termsUnreachable.mainnetBuild.spec.ts`: the mainnet production build with the service out of reach sends nothing and says it could not confirm; a wallet the screening oracle flags is disconnected and the window closes.
- `browser-e2e/screening.ts` flags a wallet while the page is open, on the recordings of Ethereum in `browser-e2e/recordings/`.
- How the tests are run: `vaults.md`, "Browser end-to-end tests".
