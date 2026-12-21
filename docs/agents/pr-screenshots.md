# Screenshots for a PR

A change to anything the app renders (a component's markup or classes, `src/index.css`, a design token) ships before and after screenshots, light and dark, attached to the PR (`CODING_STANDARDS.md`, "Keyboard and accessibility", item 9). Add a narrow viewport when the layout responds to width.

## Capture

The E2E spec that reaches the state takes the picture:

```ts
import { capture } from "../support/capture";

await capture(page, "editor-color-split-buttons", { around: [textColor, highlightOptions] });
```

`capture` does nothing unless `E2E_CAPTURE_DIR` is set, so the suite runs as before. When set, it saves `<name>.<project>.light.png` and `.dark.png`, switching the theme through the emulated color scheme; `around` crops to those elements plus 24px. Call it before the test's layout assertions, so the "before" run still captures when the branch fixes what those assertions check.

## Before and after

Run the selected test through the helper, which takes the "before" shots from the merge-base with the base branch in a temporary worktree and the "after" shots from this branch:

```bash
pnpm screenshots -g "narrow, whole half"
pnpm screenshots --grep @wf:settings-primary-color --project=webkit
SCREENSHOTS_OUT=/tmp/x pnpm screenshots -g "..."
SCREENSHOTS_BASE=origin/release pnpm screenshots -g "..."
```

`scripts/pr-screenshots.sh` shares the local `node_modules/` and `vendor/` assets with the base worktree and lays this branch's `e2e/` over it. Its "before" failures are reported, not fatal; the "after" run goes through `pnpm test:e2e` and must pass. It writes `/tmp/<branch>/screenshots/{before,after}/`, a `screenshots.md` table for the PR body, and `attach-args.txt`.

## Attach

Look at every image before attaching it: #229 shipped a misaligned hue thumb and a cropped toolbar trigger that no assertion covered and one glance would have caught.

`gh` 2.99 or later uploads each `--attach` file to GitHub and rewrites the body's local image links to uploaded URLs, so no image is committed:

```bash
cat body.md /tmp/<branch>/screenshots/screenshots.md > /tmp/pr-body.md
gh pr create --title "..." --body-file /tmp/pr-body.md $(cat /tmp/<branch>/screenshots/attach-args.txt)
```

For an open PR:

```bash
gh pr edit --body-file /tmp/pr-body.md $(cat /tmp/<branch>/screenshots/attach-args.txt)
```
