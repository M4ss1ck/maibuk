import { capture } from "../support/capture";
import { tabTo } from "../support/keyboard";
import { giveFile, isPaused, recordClip, tone } from "../support/media";
import { expect, test } from "../support/test";

test.use({ library: "oneBookThreeChapters" });

test.describe("Media in Presentations", () => {
  test("insert video and audio, set them up by keyboard, keep them after a reload and play them @wf:presentations-media @chromium-only", async ({
    page,
    mod,
  }) => {
    await page.goto("/presentations");
    await tabTo(page, page.getByRole("button", { name: "New Presentation" }), { max: 20 });
    await page.keyboard.press("Enter");
    await page.keyboard.type("Film night");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/presentations\/[\w-]+$/);
    const clip = await recordClip(page);

    await giveFile(page, "slide-insert-input", "Boat.webm", "video/webm", clip);
    const playback = page.getByRole("region", { name: "Playback" });
    await tabTo(page, playback.getByRole("switch", { name: "Loop" }), { max: 80 });
    await page.keyboard.press("Space");
    await capture(page, "presentations-media-video");

    await giveFile(
      page,
      "slide-insert-input",
      "Broken.mp4",
      "video/mp4",
      Buffer.from("not a film")
    );
    await expect(page.getByText(/This device cannot play this file\. It was added/)).toBeVisible();
    await page.keyboard.press(`${mod}+z`);

    await giveFile(page, "slide-insert-input", "Waves.wav", "audio/wav", tone());
    await tabTo(page, playback.getByRole("switch", { name: "Keep playing on later Slides" }), {
      max: 80,
    });
    await page.keyboard.press("Space");
    await capture(page, "presentations-media-audio");
    await page.keyboard.press(`${mod}+m`);
    await expect(page.getByRole("grid", { name: "Slides" }).getByRole("row")).toHaveCount(2);
    await giveFile(page, "slide-background-video-input", "Sea.webm", "video/webm", clip);
    await expect(page.getByRole("button", { name: "Remove video background" })).toBeVisible();
    await capture(page, "presentations-media-background");
    await tabTo(page, page.getByRole("button", { name: "Back", exact: true }), {
      max: 80,
      backwards: true,
    });
    await page.keyboard.press("Enter");
    const card = page.getByRole("grid", { name: "Presentations" }).getByRole("row");
    await expect(card).toContainText("2 Slides");
    await page.reload();
    await tabTo(page, card, { max: 20 });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("grid", { name: "Slides" }).getByRole("row")).toHaveCount(2);

    await page.keyboard.press(`${mod}+Enter`);
    const video = page.getByLabel("Boat");
    const audio = page.getByLabel("Waves");
    await expect.poll(() => isPaused(video)).toBe(false);
    await expect.poll(() => isPaused(audio)).toBe(false);
    await expect(page.getByLabel("Broken")).toHaveCount(0);

    const opened = page.waitForEvent("popup");
    await page.keyboard.press("s");
    const speaker = await opened;
    const pause = speaker.getByRole("button", { name: "Pause Boat" });
    await tabTo(speaker, pause, { max: 20 });
    await capture(speaker, "presentations-media-speaker");
    await speaker.keyboard.press("Enter");
    await expect.poll(() => isPaused(video)).toBe(true);

    await page.bringToFront();
    await page.keyboard.press("End");
    await expect(page.getByTestId("backdrop-video")).toBeAttached();
    await expect.poll(() => isPaused(page.getByTestId("backdrop-video"))).toBe(false);
    expect(await isPaused(audio)).toBe(false);
    await capture(page, "presentations-media-present");
  });
});
