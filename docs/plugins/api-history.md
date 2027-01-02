# Plugin API version history

What each Plugin API patch added. Before 1.0 a patch is additive (ADR 0029), so a Plugin that declares `^0.1.n` keeps loading on every later 0.1 host, and a host older than the patch a Plugin needs refuses it with the usual compatibility message. The compatibility test in `src/test/unit/features/plugins/plugin-api-version.test.ts` pins each step.

- **0.1.1**: before 1.0 a Plugin API patch is additive, so a `^0.1` Plugin keeps loading on 0.1.1, and a Plugin that needs the 0.1.1 addition declares `^0.1.1` and is refused by a 0.1.0 host with the usual compatibility message (#530, ADR 0029).
- **0.1.2**: adds the editor's language and the Ephemeral editor entity (ADR 0030).
- **0.1.3**: adds the Plugin Endpoint request and its `client.onEndpointRequest` handler, which a Plugin holding `serve` answers (#586, ADR 0031).
- **0.1.4**: adds the Plugin Endpoint address a Plugin reads and the event that tells it when that address moved (#587).
- **0.1.5**: adds the Book and Chapter read fields and the Book, Chapter, and Note writes #588 added, all additive: a `^0.1.4` Plugin keeps loading.
- **0.1.6**: adds `permissions.granted` and `permissions.changed`, so a Plugin learns the Plugin Permissions it holds (#591), all additive: a `^0.1.5` Plugin keeps loading.
- **0.1.7**: adds `expectedUpdatedAt` to `library.notes.update`, so a Plugin's Note write is refused when the Note changed since it was read (#593), and Tags to `library.notes.create`, so a new Note lands with its Tags in the same write; both additive: a `^0.1.6` Plugin keeps loading.
- **0.1.8**: adds `library.search`, so a Plugin searches the Library with the same query and switches as Library Search (#641), additive: a `^0.1.7` Plugin keeps loading.
- **0.1.9**: adds the `files` namespace and its `files:pick` Plugin Permission, so a Plugin reads files the author picks (ADR 0036, #653), additive: a `^0.1.8` Plugin keeps loading.
- **0.1.10**: adds `files.save` and its `files:save` Plugin Permission, so a Plugin hands the host a file to save as one cloned Blob (ADR 0040, #735), additive: a `^0.1.9` Plugin keeps loading.
- **0.1.11**: adds the `fonts` namespace, so a Plugin lists and reads the PDF Fonts installed on this device (#751), additive: a `^0.1.10` Plugin keeps loading.
- **0.1.12**: adds `files.dropped`, so a Plugin holding `files:pick` receives the files the author drops on its own pages (#828), additive: a `^0.1.11` Plugin keeps loading.
- **0.1.13**: adds Canvas Reference sources and the `canvasReference` host requests, so a Plugin lists and opens its own items in the Canvas picker (#836), additive: a `^0.1.12` Plugin keeps loading.
- **0.1.14**: adds `navigation.return` and `navigation.returnTargetChanged`, so a Plugin page returns to where it was opened and learns that target (#786), additive: a `^0.1.13` Plugin keeps loading.
- **0.1.15**: lets `canvasReference.resolve` answer an image and a source declare `preview` (#847), additive: a `^0.1.14` Plugin keeps loading.
- **0.1.16**: adds `notifications.system`, `notifications.cancel`, `notifications.systemStatus` and `notifications.requestSystemPermission` behind the `system-notifications` Plugin Permission (#869), additive: a `^0.1.15` Plugin keeps loading.
- **0.1.17**: adds the `folder` option on `files.pick`, so a Plugin gets one File Grant per matching file in a picked folder and its subfolders (#947), additive: a `^0.1.16` Plugin keeps loading.
- **0.1.18**: adds the `multiple` option on `files.pick`, so a Plugin lets the author pick several files in one dialog and gets one File Grant per file in a grants list (#948), additive: a `^0.1.17` Plugin keeps loading.
- **0.1.19**: adds `keys.claimVolume` and `keys.releaseVolume`, so a Plugin page on screen turns volume up and down into its own Commands on Android (#952), additive: a `^0.1.18` Plugin keeps loading.
- **0.1.20**: adds `lookup.word`, Word Lookup for Plugins with no Plugin Permission (#962), additive: a `^0.1.19` Plugin keeps loading.
- **0.1.21**: adds `delivered` to the `keys.claimVolume` result, true where the volume keys reach the Plugin's Commands (#999), additive: a `^0.1.20` Plugin keeps loading.
- **0.1.22**: adds `library.books.create`, so a Plugin creates an empty Book it then fills with Chapters, and `library.books.importEpub`, so a Plugin imports an EPUB it holds a File Grant for through Maibuk's own EPUB Import (#1453), additive: a `^0.1.21` Plugin keeps loading.
- **0.1.23**: adds `responseType: "arrayBuffer"` to `network.fetch`, so a Plugin reads the response body as raw bytes in ArrayBuffer chunks (#1454), additive: a `^0.1.22` Plugin keeps loading.
- **0.1.24**: adds `secretPlaceholders` to `network.fetch`, so the host substitutes a Plugin Secret into the URL path and query and into the body for APIs that take a credential there (#1455, ADR 0088), additive: a `^0.1.23` Plugin keeps loading.
- **0.1.25**: adds `network.requestHost` and the `hosts:request` Plugin Permission, so a Plugin asks the author for a host it could not name in advance (#1456, ADR 0089), additive: a `^0.1.24` Plugin keeps loading.
- **0.1.26**: adds Canvas content: `library.canvases.get` returns the Canvas nodes and Connections (with `includeImageSrc` for Canvas Image data), and `library.canvases.nodes.add`, `.update`, `.remove` and `library.canvases.edges.add`, `.update`, `.remove` write one node or Connection at a time with a required `expectedUpdatedAt` (#1457, ADR 0022 amendment), additive: a `^0.1.25` Plugin keeps loading.
- **0.1.27**: adds `library.canvases.create`, `.update`, and `.delete`, so a Plugin creates an empty Canvas, retitles it, and deletes it through the normal Delete path, with a required `expectedUpdatedAt` on update and delete (#1483, ADR 0022 amendment), additive: a `^0.1.26` Plugin keeps loading.
- **0.1.28**: lets a Frame compile WebAssembly (`'wasm-unsafe-eval'` in its script policy) (#693, ADR 0093), additive: a `^0.1.27` Plugin keeps loading.
- **0.1.29**: adds Plugin Tools: the `contributes.tools` manifest list, the `tools.list` and `tools.call` methods behind the `plugin-tools` Plugin Permission, and the `tools.changed` event (#1573, ADR 0098), additive: a `^0.1.28` Plugin keeps loading.

This page preserves the version history that used to live in the header of `src/test/unit/features/plugins/plugin-api-version.test.ts`, deleted under ADR 0045.
