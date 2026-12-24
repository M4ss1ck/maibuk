---
status: accepted
---

# A Plugin Frame may compile WebAssembly

Spreadsheets (#693) runs IronCalc, a Rust engine compiled to WebAssembly. Its UI makes about 400 synchronous model calls, so the engine must live in the Frame beside its grid. It cannot sit in the Plugin Worker behind a port. The Frame's content security policy adds `'wasm-unsafe-eval'` to `script-src`, from Plugin API 0.1.28.

The rules:

- Only `script-src` changes. `'unsafe-eval'` stays absent, so `eval` and `new Function` stay blocked.
- The Frame keeps its opaque origin, has no network, starts no Worker, and nests no frame.
- `connect-src` stays `'none'`, so the bytes are inlined in the Frame script or arrive over the port.
- The shared base policy is unchanged, so Canvas widgets keep the policy they had.
- The Plugin Worker already allows WebAssembly, so a Plugin gains no new reach.

## Considered options

- **`'unsafe-eval'`**: rejected. It also allows turning strings into code.
- **The engine in the Worker with a separate grid**: rejected. We would write the whole spreadsheet UI ourselves.
- **A per-Plugin opt-in through the manifest**: rejected. It adds surface and protects nothing, since the Worker already allows WebAssembly.

Governs: `src/features/plugins/frame/shim.ts`
