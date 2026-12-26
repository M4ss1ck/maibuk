import type { Locator, Page } from "@playwright/test";

export async function recordClip(page: Page): Promise<Buffer> {
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 180;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("no canvas");
    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: "video/webm" });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => chunks.push(event.data);
    const stopped = new Promise((resolve) => {
      recorder.onstop = resolve;
    });
    recorder.start();
    const from = performance.now();
    await new Promise<void>((resolve) => {
      const draw = () => {
        const at = performance.now() - from;
        context.fillStyle = "#0b6e99";
        context.fillRect(0, 0, 320, 180);
        context.fillStyle = "#ffd166";
        context.fillRect((at / 1500) * 260, 60, 60, 60);
        if (at < 1500) requestAnimationFrame(draw);
        else resolve();
      };
      draw();
    });
    recorder.stop();
    await stopped;
    return [...new Uint8Array(await new Blob(chunks).arrayBuffer())];
  });
  return Buffer.from(bytes);
}

export function tone(): Buffer {
  const rate = 8000;
  const samples = rate * 4;
  const wav = Buffer.alloc(44 + samples, 128);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + samples, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(samples, 40);
  for (let at = 0; at < samples; at += 1)
    wav[44 + at] = 128 + 40 * Math.sin((at * 440 * 6.28) / rate);
  return wav;
}

export async function giveFile(
  page: Page,
  input: string,
  name: string,
  mimeType: string,
  buffer: Buffer
): Promise<void> {
  await page.getByTestId(input).setInputFiles({ name, mimeType, buffer });
}

export function isPaused(media: Locator): Promise<boolean> {
  return media.evaluate((element) => (element as HTMLMediaElement).paused);
}
