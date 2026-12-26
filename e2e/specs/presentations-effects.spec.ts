import { capture } from "../support/capture";
import { tabTo } from "../support/keyboard";
import { expect, test } from "../support/test";

test.use({ library: "oneBookThreeChapters" });

test.describe("Effects in Presentations", () => {
  test("pick Effects by keyboard, preview them, keep them after a reload and present them @wf:presentations-effects @sc:presentationEditor.setTransition @sc:presentationEditor.setEntrance @sc:presentationEditor.setExit @sc:presentationEditor.preview", async ({
    page,
    mod,
  }) => {
    await page.goto("/presentations");
    await tabTo(page, page.getByRole("button", { name: "New Presentation" }), { max: 20 });
    await page.keyboard.press("Enter");
    await page.keyboard.type("Storm talk");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/presentations\/[\w-]+$/);
    await expect(page.getByRole("grid", { name: "Slides" })).toBeVisible();
    const preview = page.getByTestId("slide-preview");

    const pick = async (keys: string, dialog: string, effect: string) => {
      await page.keyboard.press(keys);
      await expect(page.getByRole("dialog", { name: dialog })).toBeVisible();
      await page.keyboard.type(effect);
      await expect(page.getByRole("option")).toHaveCount(1);
      await capture(page, `presentations-effects-${effect.toLowerCase()}-picker`);
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await expect(preview).toBeVisible();
      await expect(preview).toBeHidden({ timeout: 15_000 });
    };

    await pick("Alt+Shift+t", "Set Slide Transition", "Rotate");
    const transition = page.getByRole("region", { name: "Transition" });
    const duration = transition.getByRole("spinbutton", { name: "Duration (seconds)" });
    await tabTo(page, duration, { max: 80 });
    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.type("0.8");
    await page.keyboard.press("Enter");
    await capture(page, "presentations-effects-properties");

    await tabTo(page, page.getByRole("button", { name: "Layers" }), { max: 80, backwards: true });
    await page.keyboard.press("Enter");
    await tabTo(page, page.getByRole("button", { name: /^Title/ }), { max: 20 });
    await page.keyboard.press("Enter");
    await pick("Alt+Shift+e", "Set Entrance", "Dissolve");
    await pick("Alt+Shift+x", "Set Exit", "Shatter");
    await capture(page, "presentations-effects-layer");

    await page.keyboard.press("Alt+Shift+p");
    await expect(preview).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(preview).toBeHidden();

    await tabTo(page, page.getByRole("button", { name: "Back", exact: true }), {
      max: 80,
      backwards: true,
    });
    await page.keyboard.press("Enter");
    const card = page.getByRole("grid", { name: "Presentations" }).getByRole("row");
    await expect(card).toBeVisible();
    await page.reload();
    await tabTo(page, card, { max: 20 });
    await page.keyboard.press("Enter");
    await expect(duration).toHaveValue("0.8");

    await page.keyboard.press(`${mod}+Enter`);
    const frame = page.getByTestId("slide-frame");
    await expect(frame).toBeVisible();
    await expect(frame).not.toContainText("Title");
    await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("effect")).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("effect")).toBeHidden();
    await expect(frame).toContainText("Title");
    await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("effect")).toBeHidden({ timeout: 15_000 });
    await expect(frame).not.toContainText("Title");
  });
});
