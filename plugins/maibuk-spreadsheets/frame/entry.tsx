import wasmUrl from "@ironcalc/wasm/wasm_bg.wasm?url";
import styles from "@ironcalc/workbook/style.css?inline";
import { startFrame } from "./app";
import { provideSessionStorage } from "./session-storage";

function decodeDataUrl(url: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), (char) => char.charCodeAt(0));
}

const style = document.createElement("style");
style.textContent = styles;
document.head.prepend(style);
provideSessionStorage(window);

const { port } = (window as unknown as { maibuk: { port: MessagePort } }).maibuk;
const mount = document.getElementById("grid");
const live = document.getElementById("selected-cell");
if (mount !== null && live !== null) {
  void startFrame({ port, wasm: decodeDataUrl(wasmUrl), mount, live });
}
