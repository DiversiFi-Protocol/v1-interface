# The site moves from Wrangler to workerd, after the change to the country check

Status: built, by `2026-12-28-the-worker-carries-the-sites-files.md`, which settles what this record left open.
Decided by Stephen on 2026-12-26, when the review of a change to the country check asked whether its tests may use Wrangler.
He chose to move the site to workerd, starting once that change is merged, over the reviewer's and the builder's recommendation to keep Wrangler for the tests only.
That change refused blocked visitors the whole site and was replaced before it was merged by `2026-12-27-unauthorized-jurisdictions-view-under-a-banner.md`, which took over its tests, so the move now follows that one.

## Question

Wrangler is Cloudflare's tool for running and deploying a Worker, and workerd is the runtime inside it, the program Cloudflare itself runs.
Stephen's rule on Wrangler (the `cloudflare-deploys` skill, `references/wrangler-decision.md`) is that a repository using it only to run and deploy a Worker replaces it with workerd and short scripts of its own, and that a repository using more of it asks him.
This repository uses more of it: `wrangler dev` runs the country check's tests, and Cloudflare Workers Builds uses Wrangler to deploy both sites and to upload a preview of every other branch.
Does Wrangler stay here?

## Decision

- app.diversifi.tech moves to workerd, with scripts of this repository's own that run, test and deploy the Worker.
- The move is a change of its own, and it starts once the change to the country check is merged.
- Until it lands, the country check's tests keep the Wrangler pinned in `browser-e2e/wrangler/`, and the sites deploy as they do now.
- Open: whether testnet.diversifi.tech, the same Worker with other settings, moves with it.
  Stephen was asked about app.diversifi.tech only, so the move's own change settles that.

## Reasoning

Stephen chose the option without adding a reason; these are the points the choice was put with.

- Security: workerd is two packages, and Wrangler brings 83 to every computer that runs the tests.
- Reliability is level: both ways test the file-serving settings that go live, which decide the addresses the Worker answers.
- Maintainability is what the move gives up: about 450 lines of scripts to keep up to date here, in place of one pinned version.

## Alternatives considered

- Keeping Wrangler for the tests only: rejected by Stephen's choice; it would have left the deploys untouched and the 83 packages in place.
- Filing the move for later without starting it: rejected by Stephen's choice of a start right after that change.
- Running the tests on workerd with an imitation of Cloudflare's file serving, while Wrangler goes on deploying: not offered, because the tests would no longer read the routing setting that goes live.

## Consequences

- The scripts replace the deploys that Cloudflare Workers Builds makes from `main` and the preview it makes of every other branch.
- The deploy script needs a Cloudflare token kept for it, where Cloudflare's build makes its own today.
- The country check's tests move to workerd with the site and go on covering every address; `browser-e2e/wrangler/` is then removed.

Plain version: the site will stop using Cloudflare's big helper program and use only the small part that runs the code, with short scripts we write ourselves.
That work starts once the change to the country check is merged.
Until then the tests use the big program, at one fixed version.
