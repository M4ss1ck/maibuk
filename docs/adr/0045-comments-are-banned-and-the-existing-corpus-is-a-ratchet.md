---
status: accepted
---

# Comments are banned, and the existing corpus is a ratchet

Maibuk stops accepting code comments. A comment may not explain what the code does, and it may not excuse what the code does badly: the first is a tautology, the second hides a bug behind prose. Names, types, tests, and small functions carry the meaning. A decision that spans modules, is hard to reverse, or would surprise the next reader goes in `docs/adr/`.

Adopting the ban found 34,354 comments (53,706 lines) in 2,544 source files, mostly one-line explanations of the declaration below them. Deleting all of them in one change is unreviewable and would erase the rationale the code still needs while its shape catches up. So the existing corpus is frozen in `scripts/comments/baseline.json` and retired as files are touched.

## Considered Options

- **Delete every comment now.** Rejected: 53,691 lines in one diff, and the review cannot tell a tautology from the one sentence that explains a platform quirk.
- **Keep "why" comments and ban only "what" comments.** Rejected: the boundary moves with every reviewer, and the repository already has a standard that says comments are minimal; it still drifted to 34k.
- **Ban comments with no ratchet.** Rejected: the rule would fail on the existing corpus, so it could not land.
- **Freeze the corpus and shrink it per change (chosen).** New comments fail `pnpm lint`; deleting a comment retires its ledger entry on the next `pnpm check:comments --update`.

## Consequences

- `pnpm lint` runs `pnpm check:comments`. A new comment fails the build with its file and line; tool directives are exempt because a tool reads them.
- The ledger only shrinks. `pnpm check:comments --update` writes the current set and refuses nothing, so a reviewer sees the retired entries in the diff.
- A comment that excuses a hack is deleted and the hack gets an issue in the same change. The `delete-comment` skill (`skills/delete-comment/`) walks a file or module through the four categories.
- Local rationale that is not ADR-worthy has to move into a test name, a type, or a smaller function. If it cannot, it is a decision and belongs in an ADR with a `status` line, the options considered, and the consequences.
- Directives stay: `// @ts-expect-error`, `// biome-ignore`, `// deprecated-api:`, `// time-budget:`, `// command-exempt:`, `// @vitest-environment`, `// @wf:` and the rest of the list in `scripts/comments/lib.mjs`. The first licence header is also kept.
- Generated and vendored sources (`*.generated.*`, `src/features/symbols/data/`, `plugins/*/assets/ui/lib/`, `plugins/*/vendor/`, `templates/`) are outside the ledger.
