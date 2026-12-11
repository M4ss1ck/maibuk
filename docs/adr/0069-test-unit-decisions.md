---
status: accepted
---

# Test unit decisions

Decisions in the unit tests outside `src/test/unit/features/` (`src/test/unit/`), recovered from code comments under ADR 0045. They govern shared test policy, the suite guards, and the CI, release, and tooling workflows those tests pin.

## Decisions

### Merge only the newest attempt of each test shard report

In `.github/workflows/ci.yml`, each `tests` job uploads its Vitest blob report under a name containing `github.run_attempt`, and the `coverage` job merges only the newest attempt of each shard. A re-run uploads a second report under the same base name, and download-artifact keeps the report with the higher ID, which can be the old failed attempt. Sharing one name across attempts can therefore merge a stale failed report instead of the re-run.

Governs: `.github/workflows/ci.yml`

### Report the time budget from the merged run even when a shard failed

In `.github/workflows/ci.yml`, the `coverage` job runs the merge with the time budget reporter configured in `vite.config.ts` and does not pass a `--reporter` flag. A `--reporter` flag would replace the configured reporter, and a merge that runs only on success would lose the time budget whenever a shard failed. The merge therefore runs after a failed shard too, unless the run was cancelled or the full run was not requested.

Governs: `.github/workflows/ci.yml`

### Typecheck in the fast CI job apart from the test shards

In `.github/workflows/ci.yml`, the `checks` job runs `pnpm typecheck` from `package.json`, which runs `tsc` over the root project and `tsc -p tsconfig.node.json --noEmit` for `vite.config.ts`. Vitest strips types without checking them, and plain `tsc` skips referenced projects, so a typecheck that runs only late in a test job or only on the root project lets test-file and Vite config type errors reach main. The `checks` job therefore needs only the gate job and runs the full typecheck apart from the test shards.

Governs: `.github/workflows/ci.yml`

### The Windows cross-build installs the NSIS header Ubuntu lacks

The `build-windows` job in `.github/workflows/release.yml` installs `Win/RestartManager.nsh` from the NSIS 3.13 zip before the tauri-action step, and `src/test/unit/update-release-config.test.ts` holds it there. Ubuntu nsis 3.08 does not ship `Win/RestartManager.nsh`, which the Tauri 2.12 installer template includes. Removing the install step makes makensis abort the Windows cross-build on Ubuntu.

Governs: `.github/workflows/release.yml`

### clearBundleType accepts a lone bundle type marker when newer rustc inlines the comparison constants

scripts/clear-bundle-type.mjs in clearBundleType accepts either six markers or one lone value marker. Newer rustc (1.99 in CI) inlines the five comparison constants, so a release binary may carry only the value marker. Reversing this and requiring six markers makes the release step throw on current compiler output instead of resetting the bundle type to UNK.

Governs: `scripts/clear-bundle-type.mjs`

### devWatchIgnored reads the filesystem because chokidar first asks without stats

scripts/dev-server.mjs in devWatchIgnored checks the filesystem when chokidar calls the matcher without stats. Chokidar asks first without stats, so a folder created after startup otherwise reads as a file path and gets watched. Reversing the disk check makes new root folders such as coverage trigger rebuilds the dev server is meant to ignore.

Governs: `scripts/dev-server.mjs`

### pnpm lint reads the Biome JSON summary because biome check exits 0 on infos

scripts/lint.mjs in lintFindings counts errors, warnings, and infos from the Biome JSON summary instead of trusting the exit code. biome check --error-on-warnings exits 0 on infos, so an exit code check passes info findings silently. Reversing this lets lint findings survive a green gate.

Governs: `scripts/lint.mjs`

### The release notes banned-words mode does not read stdin

scripts/release-notes-check.mjs in its banned words mode prints banned words without reading stdin because release.sh calls it from a terminal whose stdin stays open with no data. Reading stdin there hung the release before any AI call. Reversing this hangs the release on an open terminal stdin.

Governs: `scripts/release-notes-check.mjs`

### Suite-wide guards run beside narrowed test runs

`scripts/test-guards.mjs` selects `guardTests` tests that read repo files through `node:fs`, e2e guards, or repo scripts, and `pnpm test:guards` runs them beside narrowed runs. Vitest relates a test to a change only through imports, so a run narrowed to touched files skips tests that read files they never import, and those guards then fail in CI on the unread change. Removing the guard lane brings back suite-wide guard failures in CI after local narrowed runs pass.

Governs: `scripts/test-guards.mjs`

### Updater permissions stay limited to Linux and Windows capabilities

`src-tauri/capabilities/updater.json` grants updater permissions only on linux and windows, and `src/test/unit/update-release-config.test.ts` requires `src-tauri/capabilities/desktop.json`, whose platforms include macOS, to carry no updater permission. tauri-build rejects a permission whose plugin is absent on the target, and the updater plugin is not built for macOS. Adding updater to the desktop capability breaks the macOS build at tauri-build.

Governs: `src-tauri/capabilities/updater.json`

### The CI time budget summary repeats in the step log

`TimeBudgetReporter.onTestRunEnd` in `src/test/support/time-budget-reporter.ts` writes the time budget summary to `GITHUB_STEP_SUMMARY` and also logs the same Markdown to the step log on GitHub Actions. The job summary is not readable back through the GitHub API, while the step log is reachable with `gh run view --log`. Removing the logged copy leaves the summary only in a job summary that later readers cannot fetch through the API.

Governs: `src/test/support/time-budget-reporter.ts`

### Every app action carries a Command id or a stated exemption

The scan in src/test/unit/command-coverage.test.ts fails when a new menu entry, Item Menu action, toolbar button, or color picker ships without a commandId, a data-command, or a shortcut, and without a stated data-command-exempt or command-exempt reason. Attributes are not Commands. Naming the Command is what makes the action bindable to a Shortcut, findable in the Shortcut help, and testable, so an entry skipped without its exemption reason ships unbindable.

Governs: `src/test/unit/command-coverage.test.ts`

### ItemActionsMenu is not scanned for menu entries it renders itself

SKIP_ITEM_MENU in src/test/unit/command-coverage.test.ts excludes components/ui/ItemActionsMenu.tsx from the Command scan. ItemActionsMenu renders the Item Menu itself, so its own MenuItem is the shared implementation rather than an app menu entry. Scanning it fails the guard on the implementation every Item Menu reuses.

Governs: `src/test/unit/command-coverage.test.ts`

### CanvasToolPanel is not scanned for editor toolbar buttons

SKIP_TOOLBAR_BUTTON in src/test/unit/command-coverage.test.ts excludes features/canvas/CanvasToolPanel.tsx from the Command scan. CanvasToolPanel defines its own ToolbarButton, a plain canvas tool button rather than the editor toolbar primitive, so its ToolbarButton tags are not the ones the guard is about. Scanning them demands Command ids on canvas tools that are not editor toolbar actions.

Governs: `src/test/unit/command-coverage.test.ts`

### Native MenuTrigger anchors pass an explicit triggerRef to their Popover

In src/test/unit/menu-positioning.test.ts, missingAnchors refuses a native button inside MenuTrigger without a matching Popover triggerRef. A native button does not consume the MenuTrigger React Aria context, so without triggerRef the Popover gets no calculated top or left and renders at the viewport origin. Removing the requirement, or simplifying an anchor to a plain button without the ref, misplaces every such menu.

Governs: `src/test/unit/menu-positioning.test.ts`

### The dev server guard skips package imports and conformance fixtures Vite never loads in dev

src/test/unit/scripts/dev-server.test.ts in NOT_WATCHED skips node_modules and the conformance output prefix when scanning app imports. Vite never watches packages, and the conformance fixtures are embedded only by a VITE_PLUGIN_CONFORMANCE=1 build through src/features/plugins/conformance/fixture.ts, which the dev server never loads. Reversing the skip makes the guard fail on imports dev serving cannot watch and conflates a special build with the dev server.

Governs: `src/test/unit/scripts/dev-server.test.ts`

### Every Node version source reads the single .node-version pin

vite.config.ts passes Node 26 flags so the suite assumes one Node major, and .node-version, package.json devEngines.runtime, pnpm-lock.yaml, and the GitHub workflows all read that same pin as pinned in src/test/unit/scripts/node-version-pin.test.ts. Pnpm runs scripts on the lockfile Node even when the shell node is older. Reversing the single pin lets a tool run a different Node major than the flags and CI assume.

Governs: `src/test/unit/scripts/node-version-pin.test.ts`

### Tests wait for the asserted condition instead of a fixed wait

`src/test/unit/test-fixed-waits.test.ts` bans fixed waits such as `setTimeout(resolve, 0)` in tests and shared test support through its fixed waits guard. A fixed wait guesses how many event loop turns the work needs, and on a busy CI runner a MessagePort delivery, a React commit outside act, or a real hash lands a few turns later, so the next assertion fails at random before the checked work lands, as in the October 2026 flakes recorded in `docs/research/flaky-tests-2026-10.md`. Tests instead wait for the asserted condition with `findBy*`, `waitFor`, or `vi.waitFor` on the suite wait limit, or on a promise the code resolves when it is done. Restoring a fixed wait brings back those random failures on busy runners while passing on an idle laptop.

Governs: `src/test/unit/test-fixed-waits.test.ts`

### Tests use the suite timeout instead of per-file raises

The test named "keeps timeout literals out of tests unless a comment says why" in `src/test/unit/test-time-budget.test.ts` rejects timeout literals that lack a `time-budget:` marker comment, and `src/test/setup.ts` fails any test running outside the allowed timeouts. Per-file raises are how the suite ended up at the edge of every limit, because each raise fixes the test that is red that day and hides the next one. A test that needs longer instead goes through the listed exception path in `src/test/time-budget.ts` with its reason, or is made cheaper or split.

Governs: `src/test/unit/test-time-budget.test.ts`

### Controls hidden until hover carry a coarse pointer path

`src/test/unit/touch-reachability.test.ts` fails a class string that hides an element and reveals it with `hover:` or `group-hover:` unless the same string carries a `pointer-coarse:` class or the string is listed in `EXEMPTIONS` with its touch path. Tailwind 4 applies `hover:` and `group-hover:` only under the hover hover media query, and touch screens have no hover, so a hover only control never appears on Android, as Notes once had no way to be deleted there. Removing the coarse pointer requirement recreates controls that touch and Android authors cannot reach.

Governs: `src/test/unit/touch-reachability.test.ts`
