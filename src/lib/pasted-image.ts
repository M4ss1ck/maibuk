import { IS_DESKTOP, getClipboard } from "@/lib/platform";

const NATIVE_PASTE_FALLBACK_MS = 1000;

function waitForPastedImage(sink: HTMLElement): Promise<void> {
  return new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      if (sink.querySelector("img")?.getAttribute("src")) settle();
    });
    const timer = setTimeout(settle, NATIVE_PASTE_FALLBACK_MS);
    function settle() {
      clearTimeout(timer);
      observer.disconnect();
      resolve();
    }
    observer.observe(sink, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["src"],
    });
  });
}

function imageFileOn(data: DataTransfer): File | null {
  const file = Array.from(data.files).find((candidate) => candidate.type.startsWith("image/"));
  if (file) return file;
  const itemFile = Array.from(data.items)
    .map((item) => (item.kind === "file" ? item.getAsFile() : null))
    .find((candidate): candidate is File => candidate?.type.startsWith("image/") ?? false);
  return itemFile ?? null;
}

function isCopiedFile(data: DataTransfer): boolean {
  const types = Array.from(data.types ?? []);
  return types.length === 1 && types[0] === "text/uri-list" && data.getData("text/uri-list") === "";
}

async function captureNativePaste(): Promise<Blob | null> {
  const previous = document.activeElement;
  const sink = document.createElement("div");
  sink.setAttribute("contenteditable", "true");
  sink.setAttribute("aria-hidden", "true");
  sink.tabIndex = -1;
  sink.style.cssText =
    "position:fixed;left:-10000px;top:0;width:1px;height:1px;opacity:0;overflow:hidden";
  document.body.append(sink);
  const landed = waitForPastedImage(sink);
  sink.focus({ preventScroll: true });

  await landed;
  const src = sink.querySelector("img")?.getAttribute("src");
  sink.remove();
  if (previous instanceof HTMLElement && previous.isConnected && previous !== document.body) {
    previous.focus({ preventScroll: true });
  }
  if (!src) return null;

  const blob = await (await fetch(src)).blob();
  return blob.type.startsWith("image/") ? blob : null;
}

export function claimPastedImage(
  event: ClipboardEvent,
  { capture }: { capture: boolean }
): Promise<Blob | null> | null {
  const data = event.clipboardData;
  if (!data) return null;

  const file = imageFileOn(data);
  if (file) {
    event.preventDefault();
    return Promise.resolve(file);
  }
  if (IS_DESKTOP && isCopiedFile(data)) {
    event.preventDefault();
    return getClipboard().then((clipboard) => clipboard.readCopiedImageFile());
  }
  if (capture && Array.from(data.types ?? []).length === 0) return captureNativePaste();
  return null;
}
