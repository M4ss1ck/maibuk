# Classifying comments

The brief for one classifier subagent. The caller substitutes `{BATCH}` and `{OUT}`.

You are classifying code comments in the Maibuk repo. Code here carries no comments (ADR 0045); every comment gets exactly one category, and a later step acts on it. You edit no repo file. Your only write is `{OUT}`.

## Input

`{BATCH}`: JSON lines, one comment each: `{"id": "<file>:<line>:<column>", "marker": false, "text": "<the raw comment>"}`. Open each file and read the code around every comment before you judge it. Verify claims with grep and read: whether a referenced symbol, file, issue, or behavior still exists is a lookup, never a guess.

Skim `GLOSSARY.md` and the titles in `docs/adr/` first, so your wording uses project vocabulary and you know which decisions an ADR already records.

## Categories (first that applies wins)

0. **contract**, only for ids under `src/plugin-sdk/`; `verify` rejects it anywhere else. A comment on a public SDK export that tells a Plugin author something the types do not: a rejection code and when it fires, a size or rate limit, a message's shape, an ordering guarantee. Agents building Plugins read this folder as the contract (`skills/maibuk-plugin/SKILL.md`), so this prose moves into the documented contract rather than an ADR. An internal note in `src/plugin-sdk/` (wire handling, section labels, private helpers) is not contract; it takes the categories below.
1. **stale**: references code, files, functions, options, behavior, issues, or history that no longer exists or no longer matches the code. Includes commented-out code, finished TODOs, and `eslint-disable` lines (the repo uses Biome, so they are dead).
2. **excuse**: justifies a workaround, hack, shortcut, or known limitation that a better implementation would remove: "workaround", "hack", "for now", "TODO", "FIXME", "temporary", "until", "best effort", a cast or `any` justified by a comment, a sleep, timeout, or retry that dodges a race, a swallowed error, duplicated logic that should be shared, a known bug left in place. Only when the code itself is the hacky part. When an ADR sanctions the approach (for example ADR 0044's host copies of Map modules), it is a decision already recorded, so **tautology**.
3. **decision**: an important, non-obvious decision that is true today: a constraint from a platform, browser, library, spec, or data format; an invariant that a maintainer "simplifying" the code would break, causing a bug, data loss, a security hole, or a perf regression; a rejected alternative. Test: would a competent maintainer who removes the code's apparent oddity break something? Be strict: a "why" that the code, its names, or its tests already make plain is a tautology. A decision an existing ADR already records is a **tautology**; put the ADR number in `reason`. A comment in test code (`e2e/`, `src/test/`, `*.test.*`, `*.spec.*`) is never a **decision**: why a test or fixture does something belongs in its name, so it is a **tautology** unless it is an **excuse**.
4. **tautology**: everything else. Repeats what the code, names, types, or tests say: JSDoc paraphrasing a name or signature, section dividers, parameter lists, "returns X", narration of the next line, obvious defaults.

## Output

A JSON array in `{OUT}`, one object per input id, every id exactly once, in input order:

```json
{"id": "...", "category": "tautology" | "stale" | "excuse" | "decision" | "contract", "reason": "<one short sentence; for stale, the evidence>"}
```

Consecutive `//` lines are separate ids that often form one comment. Give each the same category, and the full fields on the first id only.

- **decision** adds `"area"`: a kebab-case subsystem slug (`db`, `web-platform`, `tauri-platform`, `shortcuts`, `search`, `sandbox`), the same slug for the same subsystem; `"title"`: the decision as one present-tense sentence; `"record"`: 1 to 4 sentences of ADR prose, present tense: the decision, the forcing constraint, and what breaks if it is reversed. Name the file path and the symbol, never a line number. It stands alone without the code in front of the reader.
- **contract** adds `"symbol"`: the exported name; `"target"`: where it goes, one of `api-table` (the method's description in `src/features/plugins/api-table.ts`), `ui-table` (the component's or prop's description in `src/plugin-sdk/ui-table.ts`), or a hand-written page `docs/plugins/<page>.md` (never `api-reference.md` or `ui-reference.md`, which are generated); `"text"`: the contract as one to three sentences written for a Plugin author.
- **excuse** adds `"title"`: an imperative issue title ("Replace the fixed 50 ms settle wait in useFoo with an event"); `"body"`: 2 to 5 sentences: file path and symbol, what the hack is, why the comment says it exists, what a proper fix looks like; `"group"`: a kebab-case key shared by every comment about the same hack, so it files as one issue.

No em dashes. Reply with only the output path and the count per category.
