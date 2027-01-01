# One app shell with a side menu, its sections listed in one config

Status: superseded in part by `2026-12-10-dfiusd-section-on-the-devnet-through-the-v2-reserve-manager.md`: the Reserves section is now DFiUSD at `/dfiusd`, and the menu groups its sections under headings.
Superseded in part also by `2026-12-19-account-block-at-the-top-of-the-menu.md`: Account is no longer a section; the account block at the top of the menu opens its page, and the logo moved to the top bar.
Superseded in part also by `2026-12-20-footer-without-the-risk-note.md`: the footer no longer carries the risk note.
Superseded in part also by `2026-12-20-logo-at-the-top-left-of-the-menu.md`: the logo is back at the top of the menu, above the account block, and no longer in the top bar on a wide screen.
Superseded in part also by `2026-12-27-unauthorized-jurisdictions-view-under-a-banner.md`: the app no longer has a page at `/blocked`.
Decided by Stephen, 2026-12-09, in conversation, for the restyled app (PR #7's stack): "We're going to need to be able to have like a side menu. That displays different sections. So maybe use the v2 interface as a reference for like what needs to be organized. Don't like rearrange everything to be the same as the v2 interface, just in a different style, but we will need multiple sections."
The details below (the section names, `/reserves`, what Account holds, the drawer below 1024px, Reserves hidden without the pool) were chosen by the agent that built it, within that brief, and are open to Stephen's review on the PR.

## Question

The restyled app had three different frames: the swap screen and the Vaults pages each drew the diversifi.tech top nav (`AppChrome`), while Account and the not-found page sat in the old shadcn layouts (`SidebarLayout` on a wide screen, `RootLayout` with `Navbar` and `Footer` below 1024px).
More sections are coming from v2-interface (Savings, Claims, a portfolio), and a top nav has no room for them.
How should the app be laid out?

## Decision

- One frame for every page, `AppShell`, in the diversifi.tech design: a side menu beside the page on a wide screen, a drawer behind a menu button below 1024px, a top bar with the network and the wallet button, and a footer with the terms, DiversiFi's links and the risk note.
  The devnet wallet's account menu sits at the foot of the side menu.
- The sections are one list, `APP_SECTIONS`, each entry naming the section, its menu caption, the routes it owns with their pages, and whether this network has anything for it to show.
  A section without is not in the menu and has no route; adding v2's Savings, Claims or portfolio is one entry each.
- Today's sections: Reserves (the swap, mint and redeem screen, at `/reserves` and at `/`), Vaults (`/vaults`, `/vaults/:vaultAddress`) and Account (`/account`: the connected wallet, its DFiUSD and reserve coin balances, its position in each listed vault, and the settings).
- Reserves is hidden where DFiUSD is not on the network; `/` there stays the notice that says so, inside the shell.
- The terms pages and `/blocked` stay outside the shell.

## Reasoning

- One frame means the wallet button, the network and the way to every section are in the same place on every page, and a page never has to draw its own navigation.
- A side menu has room for many sections with a line saying what each is for, where the top nav had room for two short words.
- One config per section keeps the menu, the routes and the per-network rule from drifting apart, the same rule the Vaults section already followed (`2026-12-09-vaults-section-hidden-while-the-list-is-empty.md`), now applied to every section.
- v2-interface was read for what the app needs to organize (its routes, sidebar groups, section menu and pages), not for its look: v1 keeps the diversifi.tech design.
- Reserves on a network without the pool would only repeat the notice, an empty section, so it follows the same rule as Vaults; `/` keeps the decided notice (`2026-12-09-app-screen-says-when-dfiusd-is-not-on-the-network.md`).
- Account shows only what v1 can read from the chain for the wallet; v2's portfolio history needs an indexer v1 does not have.

## Alternatives considered

- Keeping the top nav and adding links to it: rejected; it does not fit more sections, least of all on a phone.
- v2-interface's layout and look (its shadcn sidebar, groups and bottom bar): rejected by Stephen's brief, which keeps the new style.
- Keeping the old shadcn layouts for the pages not yet restyled: rejected; it keeps two layout systems and two wallet buttons.
- Routes and menu entries written out separately, each guarded by its own flag: rejected; the menu and the routes can then disagree.
- Showing Reserves in the menu on a network without the pool: rejected; it would be a section with nothing in it.
- Putting the terms pages inside the shell: not done; they are long legal pages opened in a new tab and read best on their own.

## Consequences

- `src/design/sections.ts` is the only place a section is added, removed or gated; `src/App.tsx` builds the routes from it and `AppShell` builds the menu from it.
- The old layouts and their parts (`RootLayout`, `SidebarLayout`, `TwoColumnLayout`, `AppSidebar`, `Navbar`, `Footer`, the terms, learn and social popovers, the shadcn sidebar and sheet) and the old top nav `AppChrome` are gone.
- A page in the shell draws only its own `<main>`.

Plain version: every page now has the same menu down the side, the same wallet button at the top and the same small print at the bottom.
The menu lists only the parts of the app that have something to show on the network the app runs on, and a new part is added by writing one entry in one list.
