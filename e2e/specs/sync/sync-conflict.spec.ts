import type { Page } from "@playwright/test";
import { capture } from "../../support/capture";
import { expectFocusWithin, expectTabContained, tabTo } from "../../support/keyboard";
import { clickBox } from "../../support/pointer";
import { SEED_BOOK, SEED_CHAPTERS } from "../../support/seed/names";
import {
  appendAndSave,
  chapterText,
  expect,
  logEntries,
  openFirstBook,
  openSettings,
  signInAndSync,
  syncButton,
  syncFromSettings,
  syncSection,
  test,
  type SyncAccount,
} from "../../support/sync";

test.use({ library: "oneBookThreeChapters" });

const STORM = SEED_CHAPTERS[2].text;
const A_EDIT = " Device A saw the lamp go out.";
const B_EDIT = " Device B relit it before dawn.";
const conflictDialog = (page: Page) => page.getByRole("alertdialog", { name: "Sync Conflict" });

async function divergeDevices(
  page: Page,
  syncUrl: string,
  account: SyncAccount,
  openDevice: () => Promise<Page>
): Promise<Page> {
  await signInAndSync(page, syncUrl, account, `Pushed book ${SEED_BOOK.title}`);
  const deviceB = await openDevice();
  await signInAndSync(deviceB, syncUrl, account, /Pulled (remote-only )?book/);

  await openFirstBook(page, SEED_BOOK.title, STORM);
  await appendAndSave(page, A_EDIT);
  await openFirstBook(deviceB, SEED_BOOK.title, STORM);
  await appendAndSave(deviceB, B_EDIT);

  await openSettings(page);
  await syncFromSettings(page, { until: `Pushed book ${SEED_BOOK.title}` });
  return deviceB;
}

async function makeConflict(
  page: Page,
  syncUrl: string,
  account: SyncAccount,
  openDevice: () => Promise<Page>
): Promise<Page> {
  const deviceB = await divergeDevices(page, syncUrl, account, openDevice);
  await openSettings(deviceB);
  await tabTo(deviceB, syncButton(deviceB), { max: 80 });
  await deviceB.keyboard.press("Enter");
  await expect(conflictDialog(deviceB)).toBeVisible();
  await expect(conflictDialog(deviceB)).toContainText(SEED_BOOK.title);
  return deviceB;
}

async function choose(page: Page, name: string): Promise<void> {
  await tabTo(page, conflictDialog(page).getByRole("button", { name, exact: true }), { max: 10 });
  await page.keyboard.press("Enter");
  await expect(conflictDialog(page)).toBeHidden();
  await expect(syncButton(page)).toHaveText("Sync", { timeout: 20_000 });
}

test.describe("Resolve a Sync Conflict @wf:sync-conflict", () => {
  test("Keep Local & Push: B's text wins and A pulls it", async ({
    page,
    syncUrl,
    account,
    openDevice,
  }) => {
    const deviceB = await makeConflict(page, syncUrl, account, openDevice);
    const dialog = conflictDialog(deviceB);
    await expectFocusWithin(dialog);
    await expectTabContained(deviceB, dialog);
    await choose(deviceB, "Keep Local & Push");
    await expect(
      logEntries(syncSection(deviceB)).filter({ hasText: `Pushed book ${SEED_BOOK.title}` })
    ).toHaveCount(1);

    await openSettings(page);
    await syncFromSettings(page, { until: /^Pulled book/ });
    await openFirstBook(page, SEED_BOOK.title, B_EDIT.trim());
    await expect(chapterText(page)).not.toContainText(A_EDIT.trim());
  });

  test("Use Remote & Pull: B gets A's text", async ({ page, syncUrl, account, openDevice }) => {
    const deviceB = await makeConflict(page, syncUrl, account, openDevice);
    await choose(deviceB, "Use Remote & Pull");
    await expect(logEntries(syncSection(deviceB)).filter({ hasText: /^Pulled book/ })).toHaveCount(
      1
    );

    await openFirstBook(deviceB, SEED_BOOK.title, A_EDIT.trim());
    await expect(chapterText(deviceB)).not.toContainText(B_EDIT.trim());
  });

  test("Escape keeps the dialog open; Cancel changes nothing on either device", async ({
    page,
    syncUrl,
    account,
    openDevice,
  }) => {
    const deviceB = await makeConflict(page, syncUrl, account, openDevice);
    await deviceB.keyboard.press("Escape");
    await expect(conflictDialog(deviceB)).toBeVisible();
    await expectFocusWithin(conflictDialog(deviceB));
    await choose(deviceB, "Cancel");

    await openFirstBook(deviceB, SEED_BOOK.title, B_EDIT.trim());
    await expect(chapterText(deviceB)).not.toContainText(A_EDIT.trim());
    await openSettings(page);
    await syncFromSettings(page, { until: `Skipped unchanged book ${SEED_BOOK.title}` });
    await openFirstBook(page, SEED_BOOK.title, A_EDIT.trim());
    await expect(chapterText(page)).not.toContainText(B_EDIT.trim());
  });

  test("a conflict raised from the Sync status panel is answered by mouse @pointer", async ({
    page,
    syncUrl,
    account,
    openDevice,
  }) => {
    const deviceB = await divergeDevices(page, syncUrl, account, openDevice);
    await deviceB.keyboard.press("Escape");
    const status = deviceB.getByRole("button", { name: "Sync status" });
    await tabTo(deviceB, status, { max: 80, backwards: true });
    await deviceB.keyboard.press("Enter");
    const panel = deviceB.getByRole("dialog", { name: "Sync status" });
    await tabTo(deviceB, panel.getByRole("button", { name: "Sync", exact: true }), { max: 10 });
    await deviceB.keyboard.press("Enter");

    const title = deviceB.getByText("Sync Conflict", { exact: true });
    await expect(title).toBeVisible();
    await capture(deviceB, "sync-conflict-over-panel");
    const useRemote = deviceB.getByText("Use Remote & Pull", { exact: true });
    const box = await useRemote.boundingBox();
    expect(box).not.toBeNull();
    if (box) await clickBox(deviceB, box);

    await expect(title).toBeHidden();
    await expect(logEntries(panel).filter({ hasText: /^Pulled book/ })).toHaveCount(1);
    await expectFocusWithin(panel);
    await deviceB.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(status).toBeFocused();
    await expect(chapterText(deviceB)).toContainText(A_EDIT.trim());
  });
});
