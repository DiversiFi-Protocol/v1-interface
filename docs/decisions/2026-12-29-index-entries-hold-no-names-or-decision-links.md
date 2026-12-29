# Index entries hold no code names and no decision links

Status: decided.
Decided by Stephen on 2026-12-29, as a change to the documentation method all their repositories share, and applied here.

## Decision

- An index entry names its topic file, its scope, its status and its anchor in the global reference.
- An entry lists no code names and no decision records.
- The topic file names the code names it covers, in the sentences that describe them, and cites its decision records, so a grep of `docs/reference/` finds both.

Plain version: the list of topics only says what each file is about.
To find where a piece of code is described, search the folder for its name.

## Reasoning

- Changes made side by side that touch the same topic would each edit the same list lines in its entry, and conflict.
- A name in a topic file sits beside the sentence that explains it, so it is updated when that sentence is.
- Two Cloudflare settings the old entries named, `preview_urls` and `workers_dev`, are dropped rather than moved: the workerd decision (`2026-12-26-the-site-moves-from-wrangler-to-workerd.md`) removed Wrangler's settings files, so this repository has neither.

## Ruled out

- Keeping the lists in the entries, as they were before this change.
