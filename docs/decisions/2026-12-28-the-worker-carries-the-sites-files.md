# Each site's Worker carries its own files and deploys through this repository's own script

Status: decided; the switch of Cloudflare's build settings has not been made yet.
Decided by Stephen on 2026-12-26 for app.diversifi.tech (`2026-12-26-the-site-moves-from-wrangler-to-workerd.md`): workerd and scripts of this repository's own, done the way usd-prime-app did it.
The means below follow usd-prime-app's; where this site differs, the implementing agent chose, and those choices are open to his review.
Stephen decided on 2026-12-29 that testnet.diversifi.tech moves as well, and that a push to `main` starts each deploy, with Cloudflare's build service running the script and holding the token.

## Question

app.diversifi.tech was run in the tests and deployed by Wrangler, Cloudflare's tool, which also told Cloudflare's own file server which addresses to answer without the Worker.
What serves the files, runs the tests and deploys the sites without it?

## Decision

- Wrangler is removed, its settings files and its 83 test packages with it.
  `workerd`, the program Cloudflare runs, is the one package that takes its place, and only the tests run it.
- The Worker carries the app's files itself, and answers every request.
- One script packs the Worker, and the tests and the deploy both take it from there.
- One command per site, `pnpm deploy:mainnet` and `pnpm deploy:testnet`, builds and uploads it through Cloudflare's API.
  Cloudflare's build service runs them when `main` changes.
- The addresses keep the plain routes and DNS records they have.
- Other branches no longer get a preview address.
- A file named by a hash of its contents may be kept by a browser for a year.

How each part works is in `docs/reference/serving.md`.

## Reasoning

- What the tests visit is what goes out, file serving included.
  With Wrangler the files came from a local imitation of Cloudflare's file server.
- The code that holds the deploy token is this repository's own and short enough to read whole, in place of 83 packages.
- Leaving the token with Cloudflare's build service means no copy of it exists anywhere else.
- A page can no longer be served past the country check: before, a missing address under `/assets/` gave the app's page without the Worker's mark.
- Keeping hashed files for a year is what makes up for running the Worker for every file.
  Before, a page took 4 requests to the Worker on every visit, and the files under `/assets/` were asked about again each time but not counted.
  Now it takes 16 on a first visit and 4 on a later one.
- A custom domain, which usd-prime-app uses, would have to replace the DNS records these two sites already have; a route changes nothing at the address.

## Alternatives considered

- Uploading the files to Cloudflare's file server from our own script: rejected, because the tests would then run an imitation of that server, and which addresses skip the Worker would again be decided outside the code that is tested.
- Preview addresses from our own script: rejected with the choice of 2026-12-26, which gave them up; the local server shows a build instead.
- Keeping `/assets/` out of the Worker, as `2026-12-27-unauthorized-jurisdictions-view-under-a-banner.md` decided to save requests: replaced by this record, because a Worker that carries the files has to answer for all of them.
- Letting Wrangler deploy while workerd runs the tests: rejected in `2026-12-26-the-site-moves-from-wrangler-to-workerd.md`.
- Leaving testnet.diversifi.tech on Wrangler: rejected by Stephen's choice of 2026-12-29.
  Testnet would have stayed exactly as it was, but the 83 packages would have stayed for it, with two ways to run, test and deploy one app.
- Running the deploy script only on Stephen's yes each time, outside Cloudflare: rejected by the same choice.
  `main` could then have waited unpublished, but a second token would have had to exist outside Cloudflare, and each deploy would have taken a yes.

Those are the points the two choices were put to him with; he added no reason of his own.

## Consequences

- Every file counts toward Cloudflare's daily limit on requests to a Worker, where only pages did.
  On the free plan that is 100,000 a day, so the plan is checked before this goes live.
- Cloudflare's build settings have to change before this version of `main` is pushed (`docs/reference/serving.md`, "Where the deploy runs").
- About 520 lines of scripts are this repository's to keep up with Cloudflare's API.
- The first upload to Cloudflare itself is the first proof that it takes the Worker as packed.
- `workerd` is upgraded by hand, with an audit of the new version.

Plain version: the site used a big helper program from Cloudflare to test itself and to go online.
Now a short script of ours packs the site into one small program, tests exactly that, and sends exactly that to Cloudflare.
Visitors see the same site.
