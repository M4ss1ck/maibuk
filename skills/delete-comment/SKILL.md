---
name: delete-comment
description: Audit the comments in a file, module, or the whole repository, delete the tautologies, stale notes, and excuses, move real decisions into ADRs, then retire the ledger entries so the comment ratchet only shrinks.
---

# Delete comments

Maibuk bans code comments (`docs/adr/0045-comments-are-banned-and-the-existing-corpus-is-a-ratchet.md`). The ban landed with a ledger of every comment that existed at adoption; this skill is how the ledger gets smaller. Work in reviewable slices: one file, one feature module, or the files a change already touches. Never try to empty the ledger in one pass.

The inventory tool proposes categories. It is a first pass, never the verdict: it cannot tell "temporary folder" from "temporary hack". Read each comment you are about to delete, with the code around it.

## Steps

### 1. Branch and triage

Run the repository's branching block first (root `CLAUDE.md`, "Branching"). Then size the work:

```
Size: small | medium | large — why
Tests: local (which ones) | full suite — why
Delegate: solo | haiku (which units) — why
Branch: <branch name> off <resolved base>
```

Deleting comments is a mechanical edit with no behavior change: **small** unless the same change moves a decision into an ADR or files an issue for a hack, in which case **medium**.

### 2. Inventory the scope

```bash
node scripts/comments/inventory.mjs --out /tmp/comments-inventory.json
```

The summary prints comments and lines per category. The JSON has every comment with `file`, `startLine`, `endLine`, `text`, `category`, `confidence`, `reasons`, `exempt`, and the adjacent code (`before`, `after`).

Filter to your scope before reading:

```bash
node -e '
const inv = require("/tmp/comments-inventory.json");
const scope = process.argv[1];
for (const c of inv.items.filter((i) => i.file.startsWith(scope))) {
  console.log(`${c.file}:${c.startLine} [${c.category}] ${c.normalised}`);
  console.log(`  next: ${(c.after?.[0] ?? "").trim()}`);
}' src/features/notes
```

### 3. Read and classify every comment in scope

Use these four categories, in this order. A comment that does not fit is kept for now; do not force it.

| Category | Test | Action |
| --- | --- | --- |
| **Tautology** | The comment repeats the name, type, or statement below it. Removing it loses nothing. Section dividers and empty `//` lines always qualify. | Delete. |
| **Excuse** | The comment explains why a hack, workaround, known bug, or temporary path is acceptable. Phrases such as "for now", "temporarily", "workaround", "should be", "safe to ignore", "known limitation", "TODO", "HACK" are evidence, not proof: check that the code really is the compromise. | Delete, then file an issue for the underlying fix (`gh issue create`, labels from `docs/agents/triage-labels.md`) and mention the issue number in the PR body. |
| **Stale** | The comment describes code that is gone, a path or symbol that no longer exists, a planning task that shipped, or a version that moved on. | Delete. If it described a decision that still holds, treat it as a decision instead. |
| **Decision Record** | A non-obvious, hard-to-reverse choice that spans modules, constrains future code, or would surprise a reader. Most local "why" notes do **not** qualify; a test name or a smaller function is the better home. | Move to `docs/adr/NNNN-<slug>.md` with the existing frontmatter (`status: accepted`), the options considered, and the consequences. Then delete the comment. |

Directives (`// @ts-expect-error`, `// biome-ignore`, `// deprecated-api:`, `// time-budget:`, `// command-exempt:`, `// @vitest-environment`, `// @wf:`, `// <reference`, licence headers) are **not comments** for this purpose. A tool reads them. Leave them alone; the ledger does not track them.

When a decision is already covered by an ADR, the comment is either stale (delete) or a local pointer the ADR should absorb (delete and extend the ADR).

### 4. Delete

For a reviewed selection, write the ids to JSON and let the tool remove whole lines and JSX `{/* ... */}` containers:

```bash
node -e '
const fs = require("fs");
const inv = JSON.parse(fs.readFileSync("/tmp/comments-inventory.json", "utf8"));
const ids = inv.items
  .filter((c) => c.file.startsWith("src/features/notes/") && c.category === "tautology")
  .map((c) => c.id);
fs.writeFileSync("/tmp/selected.json", JSON.stringify(ids));
'
node scripts/comments/delete.mjs --ids /tmp/selected.json          # dry run
node scripts/comments/delete.mjs --ids /tmp/selected.json --apply
```

The tool refuses directives and licence headers. For a single awkward comment, edit the file by hand; the tool's line arithmetic is not a reason to delete something you have not read.

### 5. Move decision records

```bash
ls docs/adr | tail -1          # next number
```

Write the ADR first, then delete the comment in the same change. An ADR without a deleted comment, or the reverse, is half a change.

### 6. Retire the ledger and prove the tree

```bash
pnpm check:comments --update   # retires the deleted entries; the diff must only shrink
pnpm lint                      # Biome + the comment ratchet
pnpm typecheck
pnpm test:guards
pnpm test:run <touched test globs>
```

If `--update` grows the ledger, stop: a comment was added or the inventory picked one up that the previous pass missed. Growing the ledger needs an explicit decision in the PR body, not a silent update.

For Rust or CSS deletions, also run the owning lane:

```bash
cd src-tauri && cargo fmt --check && cargo test
```

### 7. Commit and report

One commit for the deletions plus the ADRs, one for the issues if they are separate. The PR body states the scope, the lines shed (from the inventory summary or `git diff --stat`), the issues filed, and the ADRs added. End with the completion status from the working agreement.

## Worked examples

- **Tautology:** `// Create book_versions table` above `CREATE TABLE book_versions` — delete. `// ----------` between test groups — delete.
- **Stale:** `// Pre-mock backup module — Task 10 will add backup imports to sync-engine.ts` after Task 10 shipped — delete. `// Clean up any remaining Tiptap-specific elements` with no code below it — delete.
- **Excuse:** `// (keep them for now, e-readers typically handle them okay)` in the HTML sanitizer — delete and file the sanitizer issue.
- **Decision Record:** `// The restore runs in a passive effect on purpose...` in `useRestoreFocus` — the ordering constraint is cross-cutting and would be reintroduced wrongly; put it in an ADR, then delete.
- **Not a comment:** `// @vitest-environment jsdom`, `// biome-ignore lint/...`, `// deprecated-api: ...`, `// time-budget: ...` — leave.

## Pitfalls

- The inventory uses Babel for TS/TSX/JS, so strings, template literals, regexes, and JSX text are safe. Rust and CSS use a masker; read those files by hand.
- A block comment that starts after code on the same line is a trailing comment; deleting it must keep the newline, or ASI can change meaning. The tool handles this; hand edits need the same care.
- `{/* ... */}` is a JSX expression container. Deleting only the comment leaves `{}`; the tool removes the container when it is empty.
- Empty `//` lines sometimes exist to force a blank line in a test table. Removing them is still correct; the formatter decides the spacing.
- Never delete a directive to make the gate pass. Add its hash to the baseline only if the ledger predates it; that is a review decision.

## Measuring the burn-down

```bash
node scripts/comments/inventory.mjs --out /tmp/comments-after.json
node -e 'const a=require("/tmp/comments-after.json"); console.log(a.lines, "comment lines remain")'
```

Report the delta, not the total: the ledger is only useful if each pass shrinks it.
