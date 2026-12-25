import type { Page } from "@playwright/test";
import { capture } from "../../support/capture";
import { pressUntilFocused, tabTo } from "../../support/keyboard";
import { leaveNoteText } from "../../support/notes";
import { SEED_NOTES } from "../../support/seed/names";
import { expect, logEntries, signInAndSync, test } from "../../support/sync";

test.use({ library: "notesWithLinksAndTags" });

const TITLE = SEED_NOTES.harborNotes;
const pushed = `Pushed note ${TITLE}`;
const pulled = new RegExp(`Pulled (remote-only )?note ${TITLE}`);

const noteText = (page: Page) => page.getByRole("textbox", { name: "Text", exact: true });
const statusButton = (page: Page) => page.getByRole("button", { name: "Sync status" });
const panel = (page: Page) => page.getByRole("dialog", { name: "Sync status" });
const syncThisNote = (page: Page) => panel(page).getByRole("button", { name: "Sync this Note" });
const conflictDialog = (page: Page) => page.getByRole("alertdialog", { name: "Sync Conflict" });

async function openNote(page: Page) {
  await page.goto("/notes");
  const cards = page.getByRole("grid", { name: "Notes" }).getByRole("row");
  await expect(cards.first()).toBeVisible();
  await tabTo(page, cards.first(), { max: 40 });
  await page.keyboard.press("Home");
  const card = page.getByRole("grid", { name: "Notes" }).getByRole("row", { name: TITLE });
  await pressUntilFocused(page, "ArrowRight", card, { max: 10 });
  await page.keyboard.press("Enter");
  await expect(noteText(page)).toBeVisible();
}

async function append(page: Page, text: string) {
  await tabTo(page, noteText(page), { max: 80 });
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(text);
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

async function openPanel(page: Page) {
  await leaveNoteText(page);
  await tabTo(page, statusButton(page), { max: 80 });
  await page.keyboard.press("Enter");
  await expect(panel(page)).toBeVisible();
}

test.describe("Sync this Note @wf:sync-note", () => {
  test("A pushes the edited Note alone; B sees it is behind and pulls it", async ({
    page,
    syncUrl,
    account,
    openDevice,
  }) => {
    await signInAndSync(page, syncUrl, account, pushed);
    const deviceB = await openDevice();
    await signInAndSync(deviceB, syncUrl, account, pulled);

    await openNote(page);
    await openPanel(page);
    await capture(page, "sync-note-in-sync", { around: [panel(page)] });
    await expect(syncThisNote(page)).toHaveAttribute("aria-disabled", "true");
    await page.keyboard.press("Escape");

    await append(page, " The tide turned early.");
    await openPanel(page);
    await capture(page, "sync-note-out-of-sync", { around: [panel(page)] });
    await expect(syncThisNote(page)).not.toHaveAttribute("aria-disabled");
    await tabTo(page, syncThisNote(page), { max: 10 });
    await page.keyboard.press("Enter");
    await expect(logEntries(panel(page)).filter({ hasText: pushed })).toHaveCount(1);
    await expect(logEntries(panel(page))).toHaveCount(1);
    await expect(syncThisNote(page)).toHaveAttribute("aria-disabled", "true");
    await expect(syncThisNote(page)).toBeFocused();

    await openNote(deviceB);
    await openPanel(deviceB);
    await expect(syncThisNote(deviceB)).not.toHaveAttribute("aria-disabled");
    await tabTo(deviceB, syncThisNote(deviceB), { max: 10 });
    await deviceB.keyboard.press("Enter");
    await expect(logEntries(panel(deviceB)).filter({ hasText: pulled })).toHaveCount(1);
    await expect(
      logEntries(panel(deviceB)).filter({ hasText: "Created pre-sync safety backup" })
    ).toHaveCount(1);
    await expect(noteText(deviceB)).toContainText("The tide turned early.");
  });

  test("Mod+Shift+Y on a Note changed on both devices asks which side wins @sc:global.syncNow", async ({
    page,
    syncUrl,
    account,
    openDevice,
  }) => {
    await signInAndSync(page, syncUrl, account, pushed);
    const deviceB = await openDevice();
    await signInAndSync(deviceB, syncUrl, account, pulled);

    await openNote(page);
    await append(page, " From device A.");
    await page.keyboard.press("ControlOrMeta+Shift+Y");
    await openPanel(page);
    await expect(logEntries(panel(page)).filter({ hasText: pushed })).toHaveCount(1);

    await openNote(deviceB);
    await append(deviceB, " From device B.");
    await deviceB.keyboard.press("ControlOrMeta+Shift+Y");
    await expect(conflictDialog(deviceB)).toBeVisible();
    await tabTo(deviceB, conflictDialog(deviceB).getByRole("button", { name: /Use Remote/ }), {
      max: 10,
    });
    await deviceB.keyboard.press("Enter");
    await expect(noteText(deviceB)).toContainText("From device A.");
    await expect(noteText(deviceB)).not.toContainText("From device B.");
  });
});
