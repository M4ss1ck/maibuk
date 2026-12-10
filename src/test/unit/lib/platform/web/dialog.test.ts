// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { webDialog } from "@/lib/platform/web/dialog";

// The picker is a transient <input type="file">. The tests capture it when
// the adapter clicks it and play the browser's part: set files, fire change
// or cancel.
function capturePicker(): Promise<HTMLInputElement> {
  return new Promise((resolve) => {
    vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(function (
      this: HTMLInputElement
    ) {
      resolve(this);
    });
  });
}

function choose(input: HTMLInputElement, files: File[]) {
  Object.defineProperty(input, "files", { value: files, configurable: true });
  input.dispatchEvent(new Event("change"));
}

describe("webDialog.openFiles()", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("opens a multi-file picker for the filter's extensions and resolves with the chosen files", async () => {
    const picker = capturePicker();
    const result = webDialog.openFiles({
      filters: [{ name: "Text", extensions: ["md", "txt"] }],
    });
    const input = await picker;

    expect(input.type).toBe("file");
    expect(input.multiple).toBe(true);
    expect(input.accept).toBe(".md,.txt");

    const files = [new File(["# A"], "a.md"), new File(["b"], "b.txt")];
    choose(input, files);

    await expect(result).resolves.toEqual(files);
  });

  it("resolves with no files when the picker is cancelled", async () => {
    const picker = capturePicker();
    const result = webDialog.openFiles({});
    (await picker).dispatchEvent(new Event("cancel"));

    await expect(result).resolves.toEqual([]);
  });
});

function trackSettlement<T>(promise: Promise<T>): { settled: () => boolean } {
  let settled = false;
  void promise.then(
    () => {
      settled = true;
    },
    () => {
      settled = true;
    }
  );
  return { settled: () => settled };
}

describe("webDialog.open()", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("resolves with the chosen file's name", async () => {
    const picker = capturePicker();
    const result = webDialog.open({
      filters: [{ name: "Text", extensions: ["md"] }],
    });
    const input = await picker;

    expect(input.accept).toBe(".md");

    choose(input, [new File(["# A"], "a.md")]);

    await expect(result).resolves.toBe("a.md");
  });

  it("resolves null when the picker is cancelled", async () => {
    const picker = capturePicker();
    const result = webDialog.open({});
    const tracker = trackSettlement(result);
    (await picker).dispatchEvent(new Event("cancel"));

    await vi.waitFor(() => expect(tracker.settled()).toBe(true));
    await expect(result).resolves.toBeNull();
  });

  it("does not settle when window focus returns before change, and takes the late choice", async () => {
    vi.useFakeTimers();
    const picker = capturePicker();
    const result = webDialog.open({});
    const tracker = trackSettlement(result);
    const input = await picker;

    window.dispatchEvent(new Event("focus"));
    await vi.advanceTimersByTimeAsync(300);

    expect(tracker.settled()).toBe(false);

    choose(input, [new File(["# A"], "a.md")]);

    await expect(result).resolves.toBe("a.md");
  });
});

describe("webDialog.openWithData()", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("resolves with the chosen file's name and bytes", async () => {
    const picker = capturePicker();
    const result = webDialog.openWithData({});
    choose(await picker, [new File(["hello"], "a.md")]);

    const picked = await result;
    expect(picked?.name).toBe("a.md");
    expect(new TextDecoder().decode(picked?.data)).toBe("hello");
  });

  it("resolves null when the picker is cancelled", async () => {
    const picker = capturePicker();
    const result = webDialog.openWithData({});
    const tracker = trackSettlement(result);
    (await picker).dispatchEvent(new Event("cancel"));

    await vi.waitFor(() => expect(tracker.settled()).toBe(true));
    await expect(result).resolves.toBeNull();
  });

  it("does not settle when window focus returns before change, and takes the late choice", async () => {
    vi.useFakeTimers();
    const picker = capturePicker();
    const result = webDialog.openWithData({});
    const tracker = trackSettlement(result);
    const input = await picker;

    window.dispatchEvent(new Event("focus"));
    await vi.advanceTimersByTimeAsync(300);

    expect(tracker.settled()).toBe(false);

    choose(input, [new File(["hello"], "a.md")]);

    const picked = await result;
    expect(picked?.name).toBe("a.md");
    expect(new TextDecoder().decode(picked?.data)).toBe("hello");
  });
});
