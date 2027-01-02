# Testing

A Plugin tests itself with the kit `@maibuk/plugin-test-kit`, the supported entry point for Plugin tests (src/features/plugins/test-kit.ts). `createTestHost()` runs the real broker and method table over an in-process MessageChannel with in-memory platform adapters, so a test hands the returned port to the Plugin's own setup and asserts against the host's records. `renderPage()` goes further: it draws one of the Plugin's pages through the real host renderer, over a real Remote UI mount, so a test drives the page with the keyboard and asserts what the host drew. `endpoint()` hands the Plugin one request on its Plugin Endpoint, through the same dispatcher the app routes outside requests with, and answers with what the Plugin returned.

## What it runs for real

- The broker: the same broker the app uses, with this Plugin's declared and granted Plugin Permissions.
- The method table: the same handlers the app wires, over an in-memory Library, storage, secrets, clipboard, and navigation.
- Library writes: `library.chapters.updateContent`, `library.chapters.create`, `library.chapters.update`, `library.chapters.delete`, `library.chapters.reorder`, `library.books.update`, `library.books.checkpoint`, `library.notes.create`, `library.notes.update`, and `library.notes.delete` change the in-memory Library through the host's own content conversion, so a test asserts the stored HTML, title, Chapter Type, Chapter Status, Tags, or order a write produced; a deleted Chapter or Note is gone from its `list` and `get`; `host.checkpoints` lists the Checkpoints taken, and a Book unchanged since its last one gets none.
- The Plugin Endpoint: `endpoint()` reads the `serve` grant the way the app does, so a request without it is answered 404, a Plugin with no handler answers 404, and a throwing handler answers 500.
- The Plugin Endpoint address: `setEndpointAddress()` fakes the bound port, so `endpoint.address` and `endpoint.addressChanged` behave as they do in the app.
- The host renderer: `renderPage(pageId)` and `renderSettingsRow(rowId)` mount the page or Settings row the way the app does, and the records the host keeps (notifications, navigations, page navigations, toolbar pressed state) are what the test asserts against.
- A refused batch: in the app, a page whose Remote UI batch the host refuses stops the Plugin. In the kit, the refusal is logged with `console.error` as it happens, and the page's `unmount()` (so `stop()` too) rejects with the violation's code and message, so the test fails on the cause, not on a `waitFor` timeout. A test that expects a refusal passes `{ allowViolations: true }` to `renderPage` or `renderSettingsRow` and asserts on `page.violations`.

The kit does not simulate the sandbox; the browser lanes prove that. It proves the host logic around a Plugin in the same jsdom the app's other suites use.

## Driving time

`createTestHost({ now, wait })` injects the clock the host's System Notification service and its in-memory adapter read. `now()` returns milliseconds, and `wait(ms, signal)` resolves only once that much time has passed, rejecting with an `AbortError` when `signal` aborts. Both default to `Date.now` and a `setTimeout` promise, read when they are called, so a suite that fakes timers installs them before scheduling and sees them through the service.

The deadline scheduler asks `wait` for a deadline in chunks of `MAX_TIMER_DELAY_MS` (2 147 483 647, the largest `setTimeout` delay), re-reading `now` after each chunk, and it fires only once `now()` has reached the deadline. A test clock therefore advances to the requested deadline before it resolves that wait, and never resolves one early. A suite that starts its clock at 0 and schedules at 100 proves nothing: 100 is already past for a real `Date.now()`, so a real-clock implementation fires at once and passes. Start the clock at `Date.now()` and schedule ahead of it instead.

## Mounting a Frame

A Plugin with custom UI receives its Frame through `client.onFrame(handler)`. `host.mountFrame(src)` mounts one the way the app does: it posts the host's frame handoff to the Plugin, so the SDK delivers a `PluginFrame` with a unique `id`, the `src` you asked for, and the port to the Frame. The returned handle collects what the Plugin sends to the Frame in `messages`, `send(message)` writes to the Plugin as the Frame would, and `close()` closes the Frame's port. `host.stop()` and `host.stopWorker()` close any Frame still mounted.

~~~ts
const client = createPluginClient(host.port);
const frames: PluginFrame[] = [];
client.onFrame((frame) => frames.push(frame));

const frame = host.mountFrame("ui/report.html");
await vi.waitFor(() => expect(frames).toHaveLength(1));
frame.send({ kind: "refresh" });
await vi.waitFor(() => expect(frame.messages).toContainEqual({ kind: "refreshed" }));
frame.close();
~~~

## Requesting the Plugin Endpoint

A Plugin holding the `serve` Permission answers the requests an outside Agent sends to `http://127.0.0.1:<port>/plugin/<pluginId>/…`. `endpoint()` hands the Plugin one such request without a socket: call `host.endpoint({ method, path, headers, body })`, where `path` is relative to the Plugin Endpoint (`/mcp`, `mcp?x=1`) and the kit prefixes `/plugin/<pluginId>`, so the Plugin sees the full path. `method` defaults to `GET`, headers may be a record or `[name, value]` pairs (pairs keep duplicates), and a string body arrives as UTF-8 bytes, with `text()` on the Plugin side for the common case.

The answer it resolves with carries the `status`, `headers` as pairs, the whole `body` as bytes, the `chunks` a streamed answer sent in order, and `text()` for the common UTF-8 case. An `AsyncIterable` body streams: `endpoint()` resolves after the stream's end, with `chunks` joined into `body` and `streamed` true.

For a streamed answer that never ends, such as a `subscriptions/listen` SSE stream, `host.endpointStream(request)` reads it chunk by chunk without waiting for its end: `head` resolves with the head, `waitForText(match)` resolves once the body contains `match`, and `close()` stops reading.

The grant is read live, exactly as in the app. `host.setGranted([])` makes the same call come back 404 without the Plugin's handler running, and granting it again lets the next request through. A Plugin that never called `onEndpointRequest` answers 404, and one whose handler throws answers 500. It also delivers `permissions.changed` to a subscribed Plugin when the set changed.

## Reading the Plugin Endpoint address

`host.setEndpointAddress(port)` fakes the listener bound on that port, as if Maibuk had picked it; `host.setEndpointAddress(null)` turns it off. A Plugin holding `serve` reads it with `client.endpoint.address()` and hears a move through `client.on("endpoint.addressChanged", listener)`, which delivers the current address on subscription. Setting the same address again fires nothing, so a test can prove a Plugin notices only real moves. Both are refused with `permission-denied` without the `serve` grant, like the read and the subscription in the app.

## Library writes and the open editor

Every Chapter, Note, and Book write the Plugin API exposes changes the in-memory Library the reads serve, with the app's own rules: `chapters.create` appends then moves to its 0-based `position` (later Chapters shift), `chapters.reorder` refuses ids that are not exactly the Book's Chapters, `chapters.update` refuses an unknown id or a call naming no field, and a title change moves the Book's Last Edited. `books.update` clears a null Genre or Target Word Count. `notes.create` files a Note in a Book, or Unfiled when `bookId` is omitted or null, and stores its Tags trimmed and deduplicated in the same write; `notes.update` renames it, replaces its content (recounting the words), trims and deduplicates its Tags like the Note tags field, and moves it between Books or to Unfiled with a null `bookId`; an unknown Note or Book is refused, and `notes.delete` removes it from the reads.

`host.setPendingEdit(id, html)` records unsaved author typing in an open Chapter or Note editor; the next Chapter or Note write or Checkpoint flushes it first, like the app does. An `updateContent` call with `expectedUpdatedAt` is refused with `conflict` when that flush landed typing in the Chapter or the Chapter changed since the read, so a test proves a Plugin never overwrites the author's typing. `library.notes.update` takes the same guard: a stale `expectedUpdatedAt` is refused with `conflict`, after the pending edit has landed, so the Note holds the author's typing and the write never replaces newer text. Without `expectedUpdatedAt` the write still runs, after the typing lands first.

~~~ts
host.setPendingEdit("ch-1", "<p>Typed</p>");

await expect(
  client.library.chapters.updateContent({
    chapterId: "ch-1",
    content: { html: "<p>Written</p>" },
    expectedUpdatedAt: expected,
  })
).rejects.toMatchObject({ code: "conflict" });
~~~

## A walk through the template test

templates/plugin/index.test.tsx is the suite a Plugin author edits. It imports the two public entries (`@maibuk/plugin-sdk`, its public subpaths, and `@maibuk/plugin-test-kit`), never a Maibuk-internal `@/...` module, which the import-boundary step refuses. It builds one host and wires the Plugin to it:

```ts
import { createPluginClient, PLUGIN_COMMAND_RUN_REQUEST } from "@maibuk/plugin-sdk";
import { servePluginUi } from "@maibuk/plugin-sdk/ui-serve";
import { createTestHost } from "@maibuk/plugin-test-kit";
import { OPEN_COMMAND, PAGE_ID, start } from "./plugin";
import manifest from "./manifest.json";

function testHost() {
  const host = createTestHost({ manifest: manifest as unknown as TestManifest });
  start(createPluginClient(host.port), servePluginUi);
  return host;
}
```

The first test runs the Command and asserts the page navigation the host recorded:

```ts
const host = testHost();
await host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: OPEN_COMMAND });
expect(host.pageNavigations).toEqual([{ pluginId: manifest.id, pageId: PAGE_ID }]);
```

The second test renders the page, finds the heading and the button by role, tabs to the button, presses Enter, and asserts the greeting changed. It awaits `page.unmount()`, which resolves once the Plugin's own React tree has unmounted, and each test ends in an awaited `host.stop()` in a `finally` block so no mount is left behind:

```ts
const page = await host.renderPage(PAGE_ID);
const user = userEvent.setup();
await screen.findByRole("heading", { name: "Hello from your Plugin" });
const greet = screen.getByRole("button", { name: "Greet" });
await tabTo(user, greet);
await user.keyboard("{Enter}");
await waitFor(() => expect(screen.getByText("Greetings: 1")).toBeInTheDocument());
await page.unmount();
```

The Plugin's side of an unmount waits one real task, so a test that fakes `setTimeout` calls `vi.useRealTimers()` before it awaits `page.unmount()` or `host.stop()`; with the clock still fake, the unmount never finishes and the test times out.

Actions are proven by `user-event` key presses that assert behavior, never by checking attributes. Only an enabled Plugin is scanned at launch, so a test that wants a Plugin's surfaces reachable goes through the same host the app uses rather than a stand-in.

## The editor API and long lists

The test kit's host provides no editor API. A suite for editor-facing controller code alone therefore drives the controller over a fake client shaped like the SDK, built from scratch: recording each paint and gating content reads makes timing and coalescing observable with no Worker or live editor (Echoes builds one this way in `editor.test.ts`). A suite that must also prove a paint travels the real routing spreads the real Plugin client and replaces only its `editor` namespace with such a fake, so the broker and the Remote UI renderer around it stay real (Echoes does this in `plugin.test.tsx`). Building the whole host fake instead would stop proving that routing.

On a page that draws many rows, accessible-name queries cost hundreds of milliseconds to seconds each, and polling with a role query inside `waitFor` can starve the repaint (or a load loop that yields between items) it is waiting for. Poll cheaply by text or by role attribute, where the renderer sets one on every row, and confirm the one element under test with a single accessible-name query. Rows also land over the Remote UI connection a tick after the press that opens them, so wait for the rows before pressing keys that move onto them. When every row carries its own Tab stop (an Item Menu button per row), a forward Tab walk to a trailing control such as Show more passes the whole page; Shift+Tab from the list body reaches that last stop in a few presses. To assert what the first frame the host draws contains, start observing the DOM before the mount completes, because the host draws asynchronously and checking only after the expected rows appear misses a transient loading frame.

## Plugin Tools

`host.callTool(localId, input)` runs one of the Plugin's own [Plugin Tools](tools.md) and resolves with its text. It rejects with the same `PluginApiError` codes the app gives. It runs as Maibuk, so it does not check the `plugin-tools` grant.

~~~ts
expect(await host.callTool("countWords", { text: "one two three" })).toBe("3 words.");
~~~

To test a caller, declare `plugin-tools` under `permissions.optional` in the test host's manifest, grant it, and call through the Plugin's client with `client.tools.list({})` and `client.tools.call({ id, input })`. `host.connectPlugins(plugins)` sets which other Plugins the caller can reach. Each entry is `{ manifest, start }`, where `start()` returns that Plugin's test host. Connecting sends `tools.changed` to the caller, and a subscription without the grant is refused.

~~~ts
host.connectPlugins([{ manifest: otherManifest, start: () => otherHost }]);
~~~

## Running tests

In the Plugin repository, `pnpm test` runs the Plugin's own tests through the kit; the template's package.json wires it to the tooling. From the Maibuk checkout, `pnpm plugin:test <path>` runs the same step over a Plugin path. `pnpm check` also runs the test step, after build, validate, typecheck, and lint. The kit runs under jsdom with Maibuk's own setup file, and that file fails a test whose timeout is not the suite's.

## The import rule for tests

Your Plugin may import `@maibuk/plugin-sdk` (and its public subpaths), a package you install in your own node_modules, or a relative file inside your own folder. `react` and `react-dom` always resolve to Maibuk's own copy, in build, test, and typecheck, so one React runs per renderer. Tests may also import `@maibuk/plugin-test-kit`; shipped source may not. The import-boundary step refuses a private `@/...` import, an absolute path, another `@maibuk/` package, a relative path that leaves the folder, and a Node builtin in shipped source. A Node builtin is allowed only in a test file.
