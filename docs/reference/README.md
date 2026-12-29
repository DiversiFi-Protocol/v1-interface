# Reference files

The global reference is [docs/app.md](../app.md).
Each topic file in this folder has an index entry of the same name in [index/](index/), and each design ruled against has a file in [rejected-proposals/](rejected-proposals/).
This file says how to write them and lists none of them.
Plain version: search `index/` for the thing you are changing, then read the topic file of the same name.

## Index entry

An entry is `index/<topic file name>.md`, so `vaults.md` is indexed by `index/vaults.md`.
It holds these, in this order, with every full sentence on its own line:

- A heading that links the topic file: `# [Vaults](../vaults.md)`.
- `Scope:` what the topic file covers, naming the code symbols, so that searching `index/` for a symbol finds the file.
- `Status:` how far what it describes is implemented.
- `Decisions:` the file names of the records in `docs/decisions/` that it depends on, or `none`.
- `Global reference:` links to its sections in `docs/app.md`.

## Ownership header

A topic file opens with its title and then a quoted block:

- `**This file owns:**` the claims and symbols that are stated here and nowhere else.
- `**This file does NOT own:**` the neighbouring claims, each with the file that does.
- `**If you find a claim in this file's scope stated somewhere else, the other copy is the one to change.**`

Under the block, `Tier-1 anchor:` names its sections in `docs/app.md`.
`Decided in:` names decision records, under the block or in the section a decision shapes.
A new topic file gets its index entry and a "Detail:" line in `docs/app.md` in the same change.

## Rejected proposals

A file is `rejected-proposals/<proposal-slug>.md` and holds one line that states the proposal, with a pointer to the decision record that ruled it out.
Search the folder before proposing a design change.
When a ruling is overturned, keep the file and add a line that says REVERSED and points to the newer record.
