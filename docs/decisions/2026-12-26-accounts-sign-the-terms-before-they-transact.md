# Accounts sign the terms before they transact

Status: decided.
Decided by Stephen on 2026-12-26: "we will have every account sign a message that says basically they've accepted the current version of our terms of service and we will save the sign messages in a database on node 1 and we'll have an API that checks", and "they're not allowed to make a transaction within our app if they have not signed the message already".
On the same day he approved the plan for it, chose the signature as the only check of eligibility, wrote that "users should have to re-sign every time the terms change", and ruled out any multisig handling of our own.
On 2026-12-28 he moved where the signatures are kept: "lets just keep them in r2 and not in node1".
Which parts below were chosen by the implementing agent is said beside them.

## Question

How does the app hold an account to the current terms before it can transact, for ordinary wallets and shared ones, and what happens when the terms change or the record cannot be reached?

## Decision

- On app.diversifi.tech and testnet.diversifi.tech an account can send nothing, token approvals, withdrawals, claims and cancels included, until it has signed the current terms.
- The account signs one free text message, which names the version of the terms, the account and the fingerprint of the exact text.
  The signed-terms service on node1 checks it and keeps it in Cloudflare R2 alone (dfi-indexer, `docs/decisions/2026-12-26-signed-terms-service.md` and `docs/decisions/2026-12-28-signed-terms-in-r2-alone.md`).
- The signature is the whole check of eligibility: the message says the account meets the eligibility rules, and the app asks for no evidence.
- Any change to the words of a signed document is a new version, and every account signs again before its next transaction.
  The signed documents are the General Terms and each product's terms; the Privacy Notice is not one of them.
- Every page stays readable without a wallet and without a signature: the app asks only when a button that sends is pressed.
- Every wallet is asked the same way, with the wallet's ordinary message signature.
- When neither the browser nor the service can say that the account signed, the app sends nothing and says so.
- A build for a public chain fails without the service's address; a local test chain has no check.

Chosen by the implementing agent, open to Stephen's review:

- After signing, the person presses their own button again; the app never starts a transaction by itself after a signature.
- One hook gives the app its wallet, a lint rule bans every other way to one, and the wallet it gives is checked again at each request, so a flow started before the terms changed stops at its next step.
- A tab that cannot read which version the site serves is treated as unable to confirm, not as up to date.
- The exact text of each version is kept in this repository beside its fingerprint.

## Reasoning

- Stephen asked for an acceptance on record from every account before it uses the app to transact, and for people who have signed to go on undisturbed, so a confirmed acceptance is remembered by the browser and never asked for again for that version.
- A fingerprint of the exact text says which words an account accepted, where a version's name alone could be given to changed words.
  The check on every build keeps the two together: nobody has to remember to record a new version.
- The message holds no time or random number, so it is the same each time for one account and version.
  A Safe collects its owners' signatures by the message, so when its owners sign on different days, the last one presses the button again and the Safe hands back the finished signature.
- Letting an unconfirmed account through when the service is down would let anyone past by blocking one request, so the app stops instead.
  Someone who has signed is not affected, because their browser remembers it.

## Alternatives considered

- Our own handling of shared wallets, counting owners or reading Safe's queue: rejected by Stephen, "they should already handle it".
- Asking for evidence of eligibility beside the signature: rejected by Stephen, who chose the signature alone.
- Asking every account to sign when it connects: not chosen; pages are to be readable without a signature.
- Checking only on the page, by disabling buttons: not chosen; a flow with several steps would go on after the terms changed under it, and each new form would need to remember the rule.
- Starting the transaction as soon as the signature is saved: not chosen; a Safe's signature can arrive days later, when the amounts and quotes behind the button are old.

## Consequences

- With node1 or Cloudflare R2 unreachable, an account whose browser holds no acceptance cannot transact in the app, a withdrawal included, as the plan Stephen approved says.
- Only this app's buttons are gated. The contracts check no signature, so anyone can still call them directly.
- A changed word on a signed page needs a recorded version, and then asks every account to sign again, so small edits to those pages are worth gathering.
- The service checks testnet accounts against Ethereum mainnet, so a Safe that exists only on Sepolia cannot sign on testnet.diversifi.tech.

Plain version: before you can do anything with money in the app, you sign a free message saying you accept our terms.
You do it once.
If the terms change, you do it again.
You can look at everything without signing.
If our service, or the online storage where it keeps the signatures, is not answering, and your browser does not remember that you signed, the app waits instead of letting you through.
