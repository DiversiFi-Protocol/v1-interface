# Visitors from an unauthorized jurisdiction view the app under a banner and cannot transact

Status: decided; its choice to keep the Worker away from the built files is replaced by `2026-12-28-the-worker-carries-the-sites-files.md`.
Decided by Stephen on 2026-12-27: "instead of entirely blocking a jursidiction for the diversifi site, just show a banner at the top that says "you are accessing this app from an unauthorized jursidiction" and block any transacting".
From a written plan he also chose which places count, the same banner for the places under near-total United States sanctions, and the new wording of the terms.
On 2026-12-28 he chose the new date of the DFiUSD Mint User Agreement.
The means below follow that plan; the choices the plan left open were made by the implementing agent and are open to his review.

## Question

The Worker in front of app.diversifi.tech sent visitors from 28 countries to a page that said they were blocked, so they could read nothing.
How can they read the app and still not transact through it, and which places does that cover?

## Decision

- Everyone gets the app.
  A visitor from an unauthorized jurisdiction sees a banner above every page, the terms included, in Stephen's words with the spelling corrected.
- They cannot transact: every swap, mint, redemption, deposit, withdrawal, claim, cancellation and approval is refused before the wallet is asked.
  Quotes, connecting a wallet and reading a position still work.
- The places are the Prohibited Jurisdictions of the General Terms, 39 that Cloudflare can tell apart.
  Iraq, which the site refused and the terms did not name, joins the terms.
- The DFiUSD Mint User Agreement, which names the same places and gains Iraq too, says "Last updated: December 2026" instead of September 2025.
  The DFiUSD Terms do not change and keep their date.
- The Worker says where the visitor stands on each page and in a header of each answer, and the app shows the banner and refuses to send by that answer.
- The app asks the site again before every request to the wallet.
- A page that does not say where its visitor stands cannot transact, except on a local chain.
- The refusal is one rule in the app's ordered list of reasons an account may not transact, after the high-risk wallet.
- The terms let such a visitor view the app, and the statement of not being a Prohibited Person is made by transacting, not by opening the app.
- The app's page at `/blocked` is removed, and its address opens the start page.

## Reasoning

- Matching the terms closes a gap both ways: 11 places the terms prohibit, Angola and Crimea among them, could transact, and Iraq was refused without being named.
- The Worker is the only part that knows where the visitor is, and it answers before the page is shown, so the banner is there from the first moment and no other service has to be asked.
- A page left open keeps the answer it opened with, so asking once would let a visitor who travels go on transacting.
  The question goes to the site before every request, so a transaction after an approval is asked about too.
- A missing answer means the site was served in some way past its Worker.
  Taking it for a yes would turn the block off without anyone noticing.
- One list of reasons means a visitor is given one, and nobody who may not transact is asked for anything first.
- The terms had everyone who opened the app declare that they are not a Prohibited Person, which a visitor who may only look cannot truthfully do.
- The Mint User Agreement says that it is amended by posting it with an updated revision date, and adding a place amends it.
- Pages are never kept by a browser or a cache, because a kept page would carry one place's answer to another.

## Alternatives considered

- Refusing these visitors the whole site, with one page at every address: Stephen's earlier choice, replaced by this one before it was merged.
- Keeping the 28 countries: rejected, because people in 11 places could go on breaking the terms with no warning.
- Refusing the whole site to places under near-total United States sanctions, with the banner for the rest: rejected, because it stops no transaction the banner does not already stop, and needs a second list and a second page.
- Leaving withdrawals and claims open to a holder in an unauthorized jurisdiction: rejected, because the request was to block any transacting.
- Leaving September 2025 on the Mint User Agreement: rejected, because the agreement asks for a new date with each amendment.
- Asking where the visitor is only when the page opens: rejected, because a page can stay open while its visitor travels.
- Taking a page without an answer as allowed: rejected, because one wrong deploy would turn the block off.
- Running the Worker for the built files too: rejected, because each of them would count toward Cloudflare's daily limit on requests to a Worker, and a file alone sends nothing.
- Wrangler among the app's own packages, for the Worker's tests: rejected, because Cloudflare's build uses the version named there, so a change for the tests would also change what deploys the site.

## Consequences

- A holder in an unauthorized jurisdiction sees their position and cannot leave it through the app; before, they could not open the app at all.
- The block works by internet address and only in the app.
  A VPN, a changed copy of the page or a call to the contracts themselves gets around it, as before.
- The app's code reaches these visitors and search engines that visit from the United States; the banner is marked so that results do not quote it.
- Every send waits for one short question to the site first, and is refused when the site does not answer.
- A mainnet or testnet build served without the Worker, as `pnpm dev` and `vite preview` do, cannot transact.

Plain version: people in places where the app may not be used can now open it and look around.
A strip at the top tells them they are somewhere the app is not allowed, and every button that moves money is off.
The website works out where they are, and asks again each time before money moves.
If it cannot tell, no money moves.
