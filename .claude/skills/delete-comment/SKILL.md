---
name: delete-comment
description: Sweep code comments out of an area of Maibuk, turning decisions into ADRs and excuses into issues, then tighten the comment ratchet.
disable-model-invocation: true
argument-hint: "[paths...]"
---

# /delete-comment

Code carries no comments (ADR 0045). `scripts/comments.mjs` holds the ratchet; this skill shrinks it one area at a time. Every comment in the slice ends in one place: deleted (tautology, stale), an issue (excuse), an ADR (decision), or, only under `src/plugin-sdk/`, the Plugin contract docs (contract). The slice is done when `pnpm lint:comments list <slice>` prints only markers.

## 1. Pick the slice

Use the paths the user gave. With none, list the directories by comment count:

```bash
node scripts/comments.mjs list | node -e 'const c={};require("readline").createInterface({input:process.stdin}).on("line",l=>{const r=JSON.parse(l);if(r.marker)return;const d=r.id.replace(/\/[^/]*$/,"");c[d]=(c[d]||0)+1}).on("close",()=>console.log(Object.entries(c).sort((a,b)=>b[1]-a[1]).slice(0,15)))'
```

A slice is one or more directories adding up to at most about 1,500 comments; split a larger directory by subdirectory or file. Branch per `CLAUDE.md` "Branching" before the first write.

## 2. List and batch

```bash
export SCRATCH="$(mktemp -d)"
node scripts/comments.mjs list <paths...> > "$SCRATCH/slice.jsonl"
```

Drop `"marker": true` rows. Split the rest into batches of about 200 comments, never splitting a file across batches.

## 3. Classify

Dispatch one subagent per batch, in parallel, with [`CLASSIFY.md`](CLASSIFY.md) as its brief and `{BATCH}` and `{OUT}` filled in. Classification is done when this passes:

```bash
node scripts/comments.mjs verify "$SCRATCH/slice.jsonl" "$SCRATCH"/out/*.json
```

It fails on a missing, duplicated, or foreign id, an unknown category, a `contract` row outside `src/plugin-sdk/`, and a contract target that is generated or outside `docs/plugins/`. Re-run the batch that produced a failure; never edit a row to pass.

## 4. Audit

Read every `decision` and `excuse` row yourself against the code. Subagents over-call decisions. The audit is done when each row passes:

- **decision**: deleting the code's oddity would break something real, and no ADR already records it. Otherwise retag it tautology.
- **excuse**: the code is the hack, and no ADR sanctions it. An ADR-sanctioned approach is a tautology.
- **stale**: the evidence in `reason` holds when you grep for it.
- **contract**: a Plugin author building against the SDK would get it wrong without the text, and the generated types and existing `docs/plugins/` pages do not already say it. Otherwise retag it.

Spot-check 20 tautology rows per batch. If you would retag more than 2, re-run that batch.

## 5. Record

- **Decisions** go into one ADR per area, `docs/adr/NNNN-<area>-decisions.md` (next free number, format of ADR 0045). Before creating one, look for an existing `*-decisions.md` ADR for that area and append to it. Each decision is a `###` heading (its title), its record, and a `Governs:` line naming the file and symbol, never a line number. Merge duplicates (consecutive `//` ids share one). Every ADR in `docs/adr/` costs every agent that reads it, so an entry earns its place: at most 120 words, governing at least one file outside test code, and saying what the code and tests do not. `src/test/unit/adr-records.test.ts` fails the sweep otherwise.
- **Excuses** file one issue per `group`, with the `needs-triage` label, following `docs/agents/issue-tracker.md`. The body names the file and symbol, what the hack is, and what a fix looks like. Check `gh issue list --search` for a duplicate first.

- **Contracts** go where `target` says: a `description` in `api-table` or `ui-table`, then `pnpm generate:plugin-api` or `pnpm generate:plugin-ui` to refresh the generated types and reference pages; or a sentence in the named `docs/plugins/` page, beside the topic it belongs to. Check the Plugin docs rule in `AGENTS.md` ("Read before you work") before editing those pages.

## 6. Delete

Write every non-marker id of the slice, in all four categories, one per line, and strip them:

```bash
node scripts/comments.mjs strip "$SCRATCH/ids.txt"
pnpm lint:fix
pnpm lint:comments update
```

`strip` removes a whole-line comment with its line, a trailing comment with its leading space, and a JSX comment with its braces. It never touches markers (`biome-ignore`, `@ts-expect-error`, `deprecated-api:`, and the rest in ADR 0045).

Then fix what the deletion exposes:

- A Fragment that only held a comment: Biome reports it in `pnpm lint`; remove the Fragment.
- An empty `catch {}` is fine once its reason is either obvious or recorded in the area ADR.
- A file under a pinned Plugin fixture (`e2e/fixtures/plugins/tracer`): regenerate the pin its test names.

## 7. Verify and report

Run the gates from `AGENTS.md` "Done means": `pnpm lint`, `pnpm typecheck`, `pnpm check:deprecated`, `pnpm test:guards`, and the tests of every touched area. Deleting comments changes no behavior, so a failure means `strip` hit a pinned or generated file, or a marker it does not know: fix the cause, and add a missing marker to `MARKERS` in `scripts/comments.mjs` with a test.

Report: comments per category, the ADRs written, the issues filed, the contract text moved, and the lines shed (`git diff --shortstat`).
