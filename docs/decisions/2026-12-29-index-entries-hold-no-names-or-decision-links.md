# Index entries hold no code names and no decision links

Status: decided; v1-interface's index entries follow the documentation skill.
Decided by Stephen with the documentation skill change (DOTF-174), and applied to this repository under DFUI-226.

## Decision

- An index entry names its topic file, its scope, its status and its anchor in the global reference.
- An entry lists no code names and no decision records.
- The topic file names the code names it covers and cites its decision records, so a grep of `docs/reference/` finds both.

## Reasoning

- Entries that list names and links are edited by every change that touches the same topic, so parallel changes conflict on the same lines.
- A name in a topic file sits beside the sentence that explains it, so it is updated when that sentence is.
- A Cloudflare setting name that no longer exists in the repository is dropped rather than moved, because the workerd decision (`2026-12-26-the-site-moves-from-wrangler-to-workerd.md`) removed the file it named.

## Ruled out

- Keeping the lists in the entries, which is what the entries held before this change.
