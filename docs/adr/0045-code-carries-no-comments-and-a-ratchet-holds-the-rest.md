---
status: accepted
---

# Code carries no comments, and a ratchet holds the rest

Source files carry no comments. A comment either repeats the code, goes stale as the code moves, excuses a hack so the next change copies it, or records a decision. Only the last kind is worth keeping, and it belongs in an ADR, where it is reviewed as a decision and does not drift line by line. A hack gets an issue, so it is fixed and not explained.

`pnpm lint` runs `scripts/comments.mjs`, which counts comments in every file Biome checks (TypeScript and JavaScript in every module flavor, including `.d.ts`, plus `.rs` and `.css`) and compares each count with `scripts/comment-baseline.json`. A file may not gain a comment. A new file starts at zero. When a file loses comments, the baseline must be lowered in the same change (`pnpm lint:comments update`), so a deletion is never quietly given back. The update command only lowers counts; raising one means editing the baseline by hand, which a reviewer sees.

Directives that a tool reads are not comments for this rule: `biome-ignore`, `@ts-expect-error` and the other `@ts-` pragmas, triple-slash references, `@vitest-environment`, `@jsxImportSource`, `#__PURE__`, `@vite-ignore`, `SAFETY:` (the Rust convention required beside each `unsafe` block, so the sweep keeps it), and the repo's own markers `deprecated-api:`, `command-exempt:`, and `time-budget:`, which their gates require. Files whose header says they are generated and must not be edited are skipped, since their comments come from the generator.

## Considered Options

- A Biome rule: Biome has no rule that reports comments, and its GritQL plugins cannot match comment trivia. A baseline per file is also outside what Biome supports.
- Delete every comment in one change: the sweep is about 34,000 comments and 54,000 lines. Sorting each one into decision, excuse, stale, or tautology is judgment work, so it runs one area at a time with `/delete-comment` (`.claude/skills/delete-comment/SKILL.md`) while the ratchet stops new ones.
- Keep comments and review them: the codebase already had a "why, not what" rule, and it held 34,000 comments, many of them what.

## Consequences

- The ratchet runs in about two seconds over the repo, inside `pnpm lint`, so CI's lint job enforces it.
- Decisions recovered from comments are grouped by area into ADRs that name the file and symbol they govern, never line numbers.
- `src/plugin-sdk/` is the one place a comment can be contract: agents building Plugins read that folder as the public API, so a comment on an export that tells a Plugin author what the types do not moves into the documented contract (the API and UI tables, whose descriptions the generators turn into typed docs, or a `docs/plugins/` page), not an ADR. `node scripts/comments.mjs verify` refuses that category anywhere else, so it cannot become a way to keep comments in the rest of the code.
- A Plugin fixture pinned by a directory hash (`e2e/fixtures/plugins/tracer`) changes hash when its comments go; its pin is regenerated in the same change.
