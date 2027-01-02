---
status: accepted
---

# Tooling decisions

Decisions in the build and test tooling (scripts/ and vite.config.ts), recovered from code comments under ADR 0045.

## Decisions

### Plain-JavaScript tooling scripts carry sibling .d.mts type mirrors instead of enabling allowJs

Each plain-JavaScript script in scripts/ carries a hand-written sibling .d.mts mirror declaring the exported types of the .mjs sibling, so tsc can type-check its tests and importers without enabling allowJs project-wide. Enabling allowJs would widen type checking to every plain JavaScript file in the repo, and deleting a mirror leaves that script test without types for the .mjs exports.

Governs: `scripts/agents-word-budget.d.mts`, `scripts/clear-bundle-type.d.mts`, `scripts/deprecated-apis.d.mts`, `scripts/dictation-bench-budget.d.mts`, `scripts/editor-highlights-bench-budget.d.mts`, `scripts/eval-release-notes.d.mts`, `scripts/fetch-dictation-runtime.d.mts`, `scripts/fetch-sync-server.d.mts`, `scripts/latest-shard-reports.d.mts`, `scripts/lint.d.mts`, `scripts/notes-filter-bench-budget.d.mts`, `scripts/palette-bench-budget.d.mts`, `scripts/plugin-conformance-gate.d.mts`, `scripts/plugin-start-bench-budget.d.mts`, `scripts/plugins-bench-budget.d.mts`, `scripts/search-bench-budget.d.mts`, `scripts/startup-screen.d.mts`, `scripts/test-guards.d.mts`, `scripts/test-stress.d.mts`, `scripts/vendor-reader.d.mts`

### AGENTS.md stays within a 2000 word budget counted as runs of non-whitespace

scripts/agents-word-budget.mjs fails when AGENTS.md exceeds AGENTS_WORD_BUDGET. Every agent session loads the whole file, so reference material belongs behind a pointer in AGENTS.md instead of in it. Words are counted as runs of non-whitespace, the wc -w way, and raising the budget or inlining reference material bloats every session context.

Governs: `scripts/agents-word-budget.mjs`

### buildBuiltInPlugins empties its output folder first and always writes index.json

scripts/build-builtin-plugins.ts buildBuiltInPlugins empties outRoot before building and writes outRoot/index.json even when nothing ships for the target. A Plugin whose manifest excludes the build target is skipped. Emptying first stops an id excluded for this target, or dropped from the list, from surviving in a stale folder from a previous run of another target and shipping anyway. index.json is built from what the folder holds after the run, so starting empty is what keeps platform-excluded Built-ins out of the shipped index.

Governs: `scripts/build-builtin-plugins.ts`

### Built-in Plugins are built through the shared buildPlugin routine as one self-contained ESM entry

scripts/build-builtin-plugins.ts builds each Built-in through buildPlugin in scripts/build-plugin.ts, the same routine the E2E fixture Plugins call, so a fixture takes the shipped path. Each build is one self-contained ESM file with nothing external and no code splitting, with the SDK from @/plugin-sdk bundled in, because the host module loader can only read that shape. The CLI reads ids from plugins/builtins.json alone and never bundles fixture Plugins, and a Built-in ships only for the platforms its manifest declares.

Governs: `scripts/build-builtin-plugins.ts`

### checkBundleSize measures the SDK plus the Plugin together against the applicable gzip limit

scripts/build-builtin-plugins.ts checkBundleSize reads each built entry named by index.json in outRoot and gzips it at level 9 against limitBytes or that Plugin's entry in BUNDLE_SIZE_LIMIT_OVERRIDES. The entry already carries the SDK, so the measurement covers the SDK plus the Plugin together. Splitting the SDK out of the measurement would understate the bytes the host loader receives.

Governs: `scripts/build-builtin-plugins.ts`

### checkFrameBundleSize budgets a Frame bundle at its recorded baseline plus headroom, with bare headroom when unrecorded

scripts/build-builtin-plugins.ts checkFrameBundleSize gzips each manifest frameEntry bundle from index.json in outRoot against the Plugin baseline in FRAME_BUNDLE_BASELINE_BYTES plus FRAME_BUNDLE_HEADROOM_BYTES. A Plugin with no recorded baseline gets the bare headroom as its budget, so an unrecorded Frame entry is still checked. Fonts never bundle into a Frame entry, so the measurement stays font-free by construction.

Governs: `scripts/build-builtin-plugins.ts`

### defaultTarget maps every Tauri desktop platform to the desktop Plugin target and android to its own

scripts/build-builtin-plugins.ts defaultTarget reads TAURI_ENV_PLATFORM, which Tauri sets for its builds. Android is its own target, while every desktop platform shares the desktop Plugin platforms, so the function collapses any non-Android Tauri value to desktop when no explicit target is given. Returning the raw Tauri platform would produce targets outside PLUGIN_PLATFORMS that manifests never declare.

Governs: `scripts/build-builtin-plugins.ts`

### Frame bundle baselines record each Plugin landing size and are not bumped by later overhaul work

scripts/build-builtin-plugins.ts records FRAME_BUNDLE_BASELINE_BYTES per Built-in from the gzipped size its Frame bundle landed at, and checkFrameBundleSize adds FRAME_BUNDLE_HEADROOM_BYTES to it. Later overhaul tickets do not bump a baseline to absorb growth; a new Plugin records its landing baseline when it gains a Frame entry. Bumping baselines routinely would turn the headroom check into a ratchet that never fails.

Governs: `scripts/build-builtin-plugins.ts`

### One built Plugin entry has a 150 KB gzip budget covering the SDK plus the Plugin together

scripts/build-builtin-plugins.ts sets BUNDLE_SIZE_LIMIT_BYTES at 150 * 1024 for one built entry checked by checkBundleSize. The built entry already carries the SDK, so the budget measures the SDK plus the Plugin together rather than the Plugin alone. Measuring the Plugin alone or raising the limit without naming a heavy third-party runtime lets shipped bundles grow past what the host budget allows.

Governs: `scripts/build-builtin-plugins.ts`

### One Frame bundle may grow by at most 150 KB gzip over its recorded baseline, fonts excluded

scripts/build-builtin-plugins.ts sets FRAME_BUNDLE_HEADROOM_BYTES as the growth allowance checkFrameBundleSize adds to each per-Plugin baseline. Fonts never bundle into a Frame entry because they stay vendored and are loaded by the HTML, so the measured number is font-free by construction and must not be adjusted for font weight.

Governs: `scripts/build-builtin-plugins.ts`

### Only Built-ins whose weight is mostly a third-party runtime carry a bundle size override

scripts/build-builtin-plugins.ts keys BUNDLE_SIZE_LIMIT_OVERRIDES by Plugin id above the default BUNDLE_SIZE_LIMIT_BYTES. Only a Plugin whose weight is mostly a third-party runtime needs one, because maibuk-mcp carries the MCP SDK plus zod and maibuk-reader carries pdf.js and the foliate-js parsers as raw source strings. Granting an override to a Plugin without that weight defeats the default budget instead of recording a measured exception.

Governs: `scripts/build-builtin-plugins.ts`

### The maibuk-maps bundle override covers its polygonize code and inlined Map Label fonts

In scripts/build-builtin-plugins.ts, BUNDLE_SIZE_LIMIT_OVERRIDES sets maibuk-maps to 600 * 1024. The Plugin carries @turf/polygonize and base Stamp art from plugins/maibuk-maps/stamp-art.ts plus four Map Label fonts from plugins/maibuk-maps/font-bytes.ts imported as ?inline data URIs, because a Worker cannot fetch font files the way the Frame stylesheet does and SVG and PNG export must embed the letterforms. The limit is the measured size plus about ten percent, rounded up to the next 50 KB; removing the inline imports or the override breaks export embedding or the build.

Governs: `scripts/build-builtin-plugins.ts`

### The maibuk-reader bundle override covers pdf.js and the foliate-js parsers carried as raw source strings

In scripts/build-builtin-plugins.ts, BUNDLE_SIZE_LIMIT_OVERRIDES sets maibuk-reader to 750 * 1024 because plugins/maibuk-reader/loaders.ts carries pdf.js core worker and display sources and foliate-js parsers from plugins/maibuk-reader/vendor/ as raw source strings. The limit is the measured size of those sources plus the Plugin and SDK, rounded up to the next 50 KB. Cutting this override to the default would fail every Reader build on weight the Plugin cannot strip without losing its reading formats.

Governs: `scripts/build-builtin-plugins.ts`

### The maibuk-reader Frame baseline is measured with gzipSync level 9 in scripts/build-builtin-plugins.ts

scripts/build-builtin-plugins.ts records the maibuk-reader Frame baseline for a reading surface that draws the PDF, Flowing, and Page views and ships Preact with them, in FRAME_BUNDLE_BASELINE_BYTES. It was measured with this file's own gzipSync at level 9; GNU gzip reads a slightly different size at the same level. Re-measuring the baseline with a different gzip tool shifts the recorded size and makes the headroom comparison inconsistent.

Governs: `scripts/build-builtin-plugins.ts`

### buildCubaModuleData sorts provinces and shapes by ISO code and sequence so source order cannot change the output

scripts/build-cuba-template.ts buildCubaModuleData sorts provinces by ISO code to build coast rings, border arcs, and one label per province, and sorts the projected rings and arcs by sequence key. The generated module therefore never depends on the order the source listed its features. Removing the sorts would make a committed generated file change whenever Natural Earth reorders features, with no map change behind it.

Governs: `scripts/build-cuba-template.ts`

### canonicalArc writes an open arc the same way regardless of the direction it runs

scripts/build-cuba-template.ts canonicalArc picks the smaller of an arc sequence and its reverse by sequenceKey comparison. A border arc shared by two provinces then has one settled written direction in the generated module. Leaving the direction to whichever ring was processed first would make the output depend on traversal order.

Governs: `scripts/build-cuba-template.ts`

### canonicalRing writes a ring the same way regardless of its starting vertex or direction

scripts/build-cuba-template.ts canonicalRing rotates a ring to its smallest starting point and picks the smaller of the forward and backward sequences. The same ring therefore renders identically whichever vertex the source started from and whichever direction it ran. Skipping canonicalisation would let source vertex order leak into the committed generated module as spurious diffs.

Governs: `scripts/build-cuba-template.ts`

### Cuba arcs are simplified with their ends pinned before coast arcs are rejoined and projected

In scripts/build-cuba-template.ts buildCubaModuleData, Douglas-Peucker pins each arc end because an open arc ends at junctions and a closed arc first and last point are the same point. Pinning keeps the ring closed and keeps every junction joined when topology.coastArcs and topology.borders are simplified separately, before joinCoastArcs and projection. Unpinned simplification could move a junction on one arc and not on its neighbour.

Governs: `scripts/build-cuba-template.ts`

### Cuba label points call polylabel directly at unit-square precision instead of reusing deepestPoint

In scripts/build-cuba-template.ts buildCubaModuleData, label points call the polylabel library at LABEL_PRECISION in unit-square coordinates. deepestPoint in plugins/maibuk-maps/faces.ts fixes its precision at 0.1 mm, which is far too coarse for a unit square, so reusing it would place labels on a grid sized for millimetre maps. Calling the same library at a fitting precision keeps the algorithm and fixes only the precision.

Governs: `scripts/build-cuba-template.ts`

### Cuba simplification uses a Douglas-Peucker tolerance of 0.005 degrees, about 550 metres on Cuba

scripts/build-cuba-template.ts sets SIMPLIFY_TOLERANCE_DEGREES to 0.005 in source degrees for simplifyArc calls in buildCubaModuleData. On Cuba that tolerance is about 550 metres, which sets how much coastline and border detail the generated template keeps. Raising it by an order of magnitude in degrees would erase visible coast detail that the metre scale is meant to preserve.

Governs: `scripts/build-cuba-template.ts`

### Cuba topology keys vertices by exact source coordinate so shared borders produce one shared arc

scripts/build-cuba-template.ts buildTopology keys vertices by their exact source coordinate in pointKey sequence matching. Two provinces that share a stretch of border therefore hand back the same arc, arcs used by one ring are coast, and arcs used by two are borders. Keying by rounded or projected coordinates instead would split shared stretches into near-duplicate arcs and misclassify borders as coast.

Governs: `scripts/build-cuba-template.ts`

### joinCoastArcs walks coast arcs unambiguously because border arcs are removed before joining

scripts/build-cuba-template.ts joinCoastArcs joins coast arcs end to end into one closed ring per island. A junction in a coast ring has exactly two coast arcs because the border arcs that met there were already removed during buildTopology, so the walk picks exactly one unused candidate at each end. A ring with no junction arrives closed and is already an island. Joining before removing borders would leave ambiguous junctions with more than two candidates.

Governs: `scripts/build-cuba-template.ts`

### projectCuba fits Cuba into the unit square with one uniform equirectangular scale

scripts/build-cuba-template.ts projectCuba computes x from longitude times cos(mean latitude) and y from negated latitude, then applies one uniform scale so the wider side spans 1 and the other axis sits centred. One scale preserves Cuba aspect ratio inside the unit square instead of stretching each axis to fill it. Per-axis scaling would distort province shapes while still fitting the square.

Governs: `scripts/build-cuba-template.ts`

### simplifyArc pins both arc ends so a junction survives independent simplification of each arc

scripts/build-cuba-template.ts simplifyArc keeps the first and last point of every arc it thins with Douglas-Peucker. An open arc ends at junctions shared with neighbouring arcs, so pinning the ends keeps coasts and borders joined after each piece is simplified on its own. Letting simplification move an end would open gaps where a coast meets a border.

Governs: `scripts/build-cuba-template.ts`

### The Cuba build keeps only islands at least a tenth of their province largest polygon

scripts/build-cuba-template.ts sets KEPT_ISLAND_SHARE to 0.1 so selectProvinces drops a province island below a tenth of that province's largest polygon. The largest islet in the pinned source is 5.3 percent of its province largest polygon, so the threshold drops every source islet while keeping real island parts of a province. Lowering the share toward the islet size would start drawing islets the template does not include.

Governs: `scripts/build-cuba-template.ts`

### The Cuba build renames the one pre-2011 province name Natural Earth still carries

scripts/build-cuba-template.ts RENAMED maps Ciudad de la Habana to La Habana in selectProvinces. Natural Earth still carries that name from before the 2011 renaming, while the generated template uses the current province name. Dropping the rename would ship the outdated label in plugins/maibuk-maps/cuba.ts.

Governs: `scripts/build-cuba-template.ts`

### The Cuba source must carry exactly sixteen features, fifteen provinces plus Isla de la Juventud

scripts/build-cuba-template.ts sets PROVINCE_COUNT to 16 and selectProvinces throws when the Cuban feature count differs. Cuba has fifteen provinces and Isla de la Juventud, so any other count means the source file is wrong rather than a variant worth accepting. Relaxing the count would let a wrong source generate a Cuba template with missing or invented provinces.

Governs: `scripts/build-cuba-template.ts`

### The Cuba template build requires the pinned Natural Earth file whose sha256 it records

scripts/build-cuba-template.ts pins SOURCE_URL at one Natural Earth commit and SOURCE_SHA256 for the file a build must match, verified in verified before parsing. The generated plugins/maibuk-maps/cuba.ts therefore comes from one reproducible source revision. Accepting a different download that merely looks like admin-1 data would silently change coasts, borders, and label points.

Governs: `scripts/build-cuba-template.ts`

### The Cuba template is generated by a TopoJSON arc pipeline on exact source coordinates with projection last

scripts/build-cuba-template.ts reads the pinned Natural Earth 1:10m admin-1 file, keeps the sixteen Cuban features, and writes the committed plugins/maibuk-maps/cuba.ts in unit coordinates. Shared borders are cut into arcs at vertices where the set of provinces using them changes, so both provinces hand back the same arc and an arc used twice is a border, while coast arcs rejoin into one closed ring per island. Douglas-Peucker thins each arc with junction ends pinned, and projection and rounding happen last because a junction is the same source coordinate on both sides and must round to the same point; the build downloads the pinned file or takes --input and checks its sha256 before writing.

Governs: `scripts/build-cuba-template.ts`

### The generated Cuba module is rendered Biome formatted so pnpm lint accepts it as written

scripts/build-cuba-template.ts renderCubaModule returns module text formatted the way Biome formats it, for the committed plugins/maibuk-maps/cuba.ts. The generated file is linted in place, so pnpm lint takes it as written without a formatting pass after generation. Rendering it in a different layout would make every regeneration fight the linter and bury real map changes in formatting churn.

Governs: `scripts/build-cuba-template.ts`

### buildFrameEntry prepends a generated banner after minification because the bundle lives in the source tree during tests

In scripts/build-plugin.ts buildFrameEntry, minification drops a Rolldown banner, so the built Frame bundle gets a plain generated banner naming its source after the build. During tests the bundle lives in the Plugin source tree, and a reader there must know not to edit it by hand. Removing the banner would leave a minified generated file that looks hand-written and invites edits the next build overwrites.

Governs: `scripts/build-plugin.ts`

### buildPlugin emits one self-contained ESM file named exactly as the manifest entry declares

scripts/build-plugin.ts buildPlugin builds one Plugin source into outDir as one self-contained ESM file, then copies manifest.json, assets, locales, and LICENSES when present beside it. The bundle is named exactly what manifest entry declares, with nothing external or code-split, so the host module loader can read it. When the manifest declares frameEntry, its TypeScript source is bundled to the declared path as one classic script for the Frame HTML to load.

Governs: `scripts/build-plugin.ts`

### buildPlugin reads only the manifest fields it needs and leaves the rest of validation to its caller

scripts/build-plugin.ts BuildPluginManifest declares only id, entry, and frameEntry, the fields buildPlugin reads. The caller validates the rest of the manifest, because importing the manifest validator here would pull bare JSON imports into the module Playwright loads for E2E fixtures. Adding validation dependencies here would break that load path even though the fields themselves are unchanged.

Governs: `scripts/build-plugin.ts`

### buildPluginFrameEntry builds the exact Frame artifact the Plugin build ships, for tests that read it from the source tree

scripts/build-plugin.ts buildPluginFrameEntry bundles one Plugin Frame entry on its own, defaulting outDir to the Plugin sourceDir so the bundle lands at the manifest bundle path in the source tree. The Vitest global setup calls it before Frame tests read that built script, so the tests run the exact artifact the Plugin build ships. Building a test-only variant instead would let Frame tests pass on a bundle production never produces.

Governs: `scripts/build-plugin.ts`

### Caller Vite define constants merge over the build defaults in scripts/build-plugin.ts

scripts/build-plugin.ts BuildPluginOptions.define entries are spread after the defaults in buildPlugin and buildFrameEntry, so a caller value wins over a default on the same key, including process.env.NODE_ENV. The E2E fixture build in e2e/support/plugin-fixtures-build.ts injects the recorder origin through the __REQUEST_LOG_ORIGIN__ define for the hostile fixture only, while the Built-in build passes no define and ships no recorder origin. Reversing the spread order would let defaults clobber caller constants, and passing the fixture define in the Built-in build would ship a test recorder origin.

Governs: `scripts/build-plugin.ts`

### External Plugin builds append their resolve aliases after the default @ alias in scripts/build-plugin.ts

scripts/build-plugin.ts BuildPluginOptions.alias entries are appended after the default @ alias to <repo>/src in buildPlugin and buildFrameEntry. The external Plugin build through scripts/plugin/cli.ts passes the SDK, test-kit, and React aliases here, while the Built-in and E2E fixture builds pass no alias and keep the default resolution. Prepending caller aliases or giving shipped builds the external set would let external resolution shadow the @ mapping that Built-ins and fixtures rely on.

Governs: `scripts/build-plugin.ts`

### Frame entries are bundled as one self-contained IIFE because a Frame runs at an opaque origin

scripts/build-plugin.ts buildFrameEntry bundles a manifest frameEntry source into one classic script at the declared bundle path, with nothing external and no code splitting. A Frame runs at an opaque origin where relative ES module imports cannot resolve, so an IIFE is the only shape its HTML can load. The entry build already filled outDir, so emptying it again for the Frame pass would wipe the Plugin entry beside the bundle.

Governs: `scripts/build-plugin.ts`

### Frame entry builds pin the development JSX transform off because a test run sets NODE_ENV

In scripts/build-plugin.ts buildFrameEntry, a Frame entry is Preact and JSX, so Vite's Oxc transform uses the automatic runtime from preact/jsx-runtime with oxc.jsx.development pinned false. Vite takes that default from NODE_ENV: a plain Node script leaves it unset and builds for production, but Vitest sets it to test, and an unpinned build there would emit jsxDEV from preact/jsx-dev-runtime. The pin gives tests the same bundle the app ships.

Governs: `scripts/build-plugin.ts`

### Imports no app code so Playwright can load the shared Plugin build

scripts/build-plugin.ts is the shared Vite build for one Plugin source folder, called by the Built-in build in scripts/build-builtin-plugins.ts and by the E2E fixture build in e2e/support/plugin-fixtures-build.ts so a fixture takes the same path a shipped Built-in does. This module deliberately imports no @/ code because the E2E global setup loads it through Playwright's ESM loader, which refuses the bare JSON imports that the manifest validator and its dictation vocabulary pull in. Validating a manifest is therefore the caller's job, with the Built-in build validating before it calls buildPlugin.

Governs: `scripts/build-plugin.ts`

### Plugin builds disable the Vite publicDir copy so the built folder holds only manifest declared files

In scripts/build-plugin.ts buildPlugin, the Vite build sets publicDir false. The built folder must hold only what the manifest declares, because the app hashes the folder contents and would otherwise hash assets the Plugin never lists. Copying public files in would break the directory hash contract for an installed Plugin.

Governs: `scripts/build-plugin.ts`

### Plugin entry builds pin the development JSX transform off because a test run sets NODE_ENV

In scripts/build-plugin.ts buildPlugin, a Plugin bundle is React and JSX, so Vite's Oxc transform uses the automatic runtime from react/jsx-runtime with oxc.jsx.development pinned false. Vite takes that default from NODE_ENV: a plain Node script leaves it unset and builds for production, but Vitest sets it to test, and an unpinned build there would emit jsxDEV. The define makes the bundle use React's production runtime, which ships jsxDEV as undefined, so that bundle would throw on its first element.

Governs: `scripts/build-plugin.ts`

### Standalone Frame entry builds default to minified bundles, like the Built-in build

scripts/build-plugin.ts BuildPluginFrameEntryOptions.minify defaults to true in buildPluginFrameEntry. That default matches the Built-in build, where buildPlugin minifies by default and buildBuiltInPlugins passes no minify value, so a standalone Frame bundle read from the source tree in tests matches the shipped artifact shape. Flipping the standalone default to unminified would make test-read bundles differ from shipped Frame bundles for no caller reason.

Governs: `scripts/build-plugin.ts`

### The Built-in Plugin build minifies entries by default while E2E fixture builds keep theirs readable

scripts/build-plugin.ts BuildPluginOptions.minify defaults to true in buildPlugin, and the Built-in build in scripts/build-builtin-plugins.ts passes no minify value, so shipped entries are minified. The E2E fixture build in e2e/support/plugin-fixtures-build.ts passes minify false so fixture bundles stay readable in the lane. Building shipped Built-ins unminified would bloat every Built-in, and minifying fixtures would hide the code the E2E lane is meant to inspect.

Governs: `scripts/build-plugin.ts`

### The Frame bundle pass never empties outDir because the Plugin entry already occupies it

In scripts/build-plugin.ts buildFrameEntry, the Vite build sets emptyOutDir false for the Frame bundle. The entry build already wrote the Plugin folder at outDir and the Frame bundle lands inside that same folder at the manifest declared path. Setting emptyOutDir true would wipe the Plugin entry and its copied files before the Frame pass finished.

Governs: `scripts/build-plugin.ts`

### The Frame IIFE global name is filler the format requires

In scripts/build-plugin.ts, the Frame build sets the lib name MaibukFrame with formats ["iife"]. Vite requires a global name for an IIFE library build and the Frame never reads it, so the name is arbitrary filler: removing the field breaks the build, and hunting for a reader of the global finds none.

Governs: `scripts/build-plugin.ts`

### clearBundleType rewrites only the bundle-type value marker to UNK and refuses every other binary layout

scripts/clear-bundle-type.mjs clearBundleType resets the Tauri __TAURI_BUNDLE_TYPE_VAR_ value in a compiled maibuk binary to UNK so an Arch package build reports an unknown bundle type, as ADR 0037 requires because pacman owns its files and the package must never Update in place. Tauri source holds five comparison constants DEB, RPM, APP, MSI, NSS plus the value the bundler overwrites, and a binary carries either six markers with the constants first in linker order (reordered under the release profile fat LTO single codegen unit) or one marker when rustc inlines the comparisons. Only the value is rewritten and any other layout throws, because a guessed patch would hide a Tauri change and could patch a comparison constant instead of the install format.

Governs: `scripts/clear-bundle-type.mjs`

### clearBundleType validates the marker layout before touching the buffer and throws leaving it untouched

scripts/clear-bundle-type.mjs clearBundleType rewrites the bundle-type marker in buffer to UNK in place and returns changed false when it already reads UNK. Unless the layout is six markers whose first five suffixes are DEB, RPM, APP, MSI and NSS in any order, or one marker holding a known bundle type, it throws leaving buffer untouched. Validating before writing is what stops a changed Tauri layout from being silently mis-patched.

Governs: `scripts/clear-bundle-type.mjs`

### The deprecation gate asks the TypeScript compiler API for suggestion diagnostics because tsc never prints them

scripts/deprecated-apis.mjs fails when code in src, plugins, scripts, or e2e uses a symbol a dependency or the DOM lib marks @deprecated. TypeScript reports those uses as suggestion diagnostics 6385-6387 with reportsDeprecated, and tsc never prints suggestions, so the gate asks the compiler through its API instead. It takes tens of seconds, so it runs in its own CI job, deprecated, rather than pnpm test:guards, and a use with no documented alternative stays only under a deprecated-api marker on the line directly above it giving the reason, with a reasonless or covering-nothing marker failing.

Governs: `scripts/deprecated-apis.mjs`

### The deprecation gate opens exactly the projects that together cover its four gated roots

scripts/deprecated-apis.mjs PROJECTS lists tsconfig.json, e2e/tsconfig.json, and scripts/tsconfig.deprecations.json, which together cover the four roots in GATED_ROOTS: src and plugins through tsconfig.json, e2e through e2e/tsconfig.json, and scripts through scripts/tsconfig.deprecations.json. The gate collects files and diagnostics from the programs those projects open, so coverage holds only while the project list and the gated roots stay in step. Dropping a project, or adding a root without a covering project, would silently stop scanning that root for deprecated APIs.

Governs: `scripts/deprecated-apis.mjs`

### The deprecation gate asks each project only for the gated files no earlier project covered

scripts/deprecated-apis.mjs main asks each project for suggestion diagnostics file by file, on the files gatedFilesByProject assigns to it: the gated files the project includes that no earlier project in PROJECTS already did. Whole-program suggestions also checked library files and the src files that e2e and scripts import, which took 98 of the gate's seconds against 38 per file, for the same findings after deduplication. Going back to whole-program diagnostics brings that time back.

Governs: `scripts/deprecated-apis.mjs`

### The deprecation gate runs on the sync API of the pinned TypeScript compiler

In scripts/deprecated-apis.mjs main, the compiler API ships with TypeScript 7 as typescript/sync. package.json pins the compiler to one minor with a tilde, so an API change (7.1 moved it from typescript/unstable/sync and replaced updateSnapshot with createSnapshot) fails in this gate during a deliberate bump rather than inside unrelated work.

Governs: `scripts/deprecated-apis.mjs`

### The dev server excludes sqlite-wasm from pre-bundling

In scripts/dev-server.mjs, DEP_EXCLUDE lists @sqlite.org/sqlite-wasm because the package starts its OPFS proxy Worker from a new URL file that Vite's pre-bundle does not contain. Pre-bundling it logged missing-file warnings and OPFS initialisation errors on every page load, and its README asks Vite users to exclude it. Serving it as shipped keeps the proxy Worker file resolvable at runtime.

Governs: `scripts/dev-server.mjs`

### The dev server watches an allowlist and pre-bundles Worker dependencies

In scripts/dev-server.mjs, WATCHED_DIRS and DEP_SCAN_ENTRIES live outside vite.config.ts so the dev-server guard test can read them without loading the config. Watching follows an allowlist because Vite's default whole-root watching includes src-tauri/target with over 200k files, which died with ENOSPC on the inotify limit, plus E2E output and root tool folders that are not in the module graph. A new folder the app imports must be added to WATCHED_DIRS or the guard test fails, and a new root tool folder is ignored until then. DEP_SCAN_ENTRIES adds every Worker entry because Vite's scan never follows new Worker(new URL(...)), so a Worker-only package such as hunspell-asm would otherwise be found at first spellcheck and trigger a mid-session reload.

Governs: `scripts/dev-server.mjs`

### The dev server watches docs/research for the plugins conformance record

In scripts/dev-server.mjs, WATCHED_DIRS includes docs/research because src/features/plugins/windows-frame-record.ts imports plugins-conformance.results.json from that folder. Removing docs/research stops dev reloads when that conformance record changes.

Governs: `scripts/dev-server.mjs`

### The dev server watches scripts for Vite config dependencies

In scripts/dev-server.mjs, WATCHED_DIRS includes scripts because scripts/startup-screen.mjs and scripts/dev-server.mjs itself are Vite config dependencies. Editing either file restarts the dev server, and removing scripts from the watch list breaks that restart.

Governs: `scripts/dev-server.mjs`

### The dev server watches vendor for the Moonshine runtime

In scripts/dev-server.mjs, WATCHED_DIRS includes vendor because vite.config.ts aliases the Moonshine runtime there as moonshine-wasm and pnpm fetch:dictation re-fetches it. Removing vendor stops edits and re-fetches of that runtime from reaching the dev server even though no src file imports it by path.

Governs: `scripts/dev-server.mjs`

### The dev watch matcher checks the filesystem without caching

In scripts/dev-server.mjs, devWatchIgnored does not cache directory checks because a new root folder such as coverage/ can appear while the server runs. Caching the answer would keep treating that new folder as a watched file or miss its contents until restart.

Governs: `scripts/dev-server.mjs`

### The Android dictation bench serves a cross-origin isolated page

In scripts/dictation-bench/android.mjs, the bench page is served cross-origin isolated on localhost so performance.now() stays fine-grained enough to judge the Dictation Command Interpreter budget in Chrome on the Android device. Serving it without COOP and COEP isolation coarsens the timers the bench depends on.

Governs: `scripts/dictation-bench/android.mjs`

### Audio time zero is when the first chunk starts playing

In scripts/dictation-conformance/harness.ts, audioT0 is set 100 ms before the first level event because that event fires when the first 100 ms audio chunk arrives, a tenth of a second after it began playing. Setting audioT0 at the event time would shift every trace time by 0.1 s and understate latency against the audio timeline.

Governs: `scripts/dictation-conformance/harness.ts`

### The conformance harness installs models from same-origin preview copies

In scripts/dictation-conformance/harness.ts, buildResult rewrites model file urls to same-origin copies served by the preview, which scripts/dictation-conformance/web.mjs links in. A Playwright route.fulfill of the 82 MB Small decoder crashes the page, so fulfilling model files in the browser is not a viable substitute.

Governs: `scripts/dictation-conformance/harness.ts`

### The conformance timing window starts at model load and filters the install

In scripts/dictation-conformance/harness.ts, buildResult opens the timing window at runStart just before host.load so loading the model counts against the bar. Buffered observer entries replayed from before that point, including the one-time model install, fall outside the window and are filtered out because the bar measures dictating, not downloading.

Governs: `scripts/dictation-conformance/harness.ts`

### The dictation conformance harness drives the production web host

In scripts/dictation-conformance/harness.ts, buildResult drives the production web recognizer host in a real browser and leaves its trace on window.__conformance.result. The harness owns no engine code and measures all timing against the audio timeline, so replacing the production host with a test double would stop the lane from measuring what ships.

Governs: `scripts/dictation-conformance/harness.ts`

### The stopped trace event is timestamped when stop resolves

In scripts/dictation-conformance/harness.ts, buildResult takes stoppedAt after awaiting host.stop() because stop() resolving means the stream has ended. Timestamping the synthetic stopped event from an earlier final event would misplace the end of the trace that contract violations are checked against.

Governs: `scripts/dictation-conformance/harness.ts`

### The conformance config reuses the root isolation headers verbatim

In scripts/dictation-conformance/vite.config.ts, the isolation headers are read from the root Vite config instead of being redefined. The conformance spike's own require-corp value is not what the app serves, so redefining the headers would test the threaded Moonshine WASM under isolation the shipped build does not provide.

Governs: `scripts/dictation-conformance/vite.config.ts`

### The conformance harness builds with the app Vite config

In scripts/dictation-conformance/vite.config.ts, the harness builds with Maibuk's own Vite config, including its plugins, worker format and the @ and moonshine-wasm aliases, so the bundling result matches the real web build. scripts/dictation-conformance/web.mjs serves the built page with the same COOP and COEP headers the root config serves, which the threaded Moonshine WASM needs for SharedArrayBuffer. A standalone config would measure a build the app never ships.

Governs: `scripts/dictation-conformance/vite.config.ts`

### The conformance driver links model files into the preview tree

In scripts/dictation-conformance/web.mjs, main symlinks the model directory into the built harness tree because scripts/dictation-conformance/harness.ts installs models from same-origin urls there. Removing the link makes model installation fail, and browser-side fulfilment is not a substitute because it crashes on the large decoder file.

Governs: `scripts/dictation-conformance/web.mjs`

### Clip cuts are measured in captured bytes

In scripts/dictation-phrases/clips.ts, ClipCutter records where each line starts and ends as offsets into one continuous capture, in captured bytes rather than wall time. Byte offsets never drift from the audio they name, whereas wall-time cuts would slip whenever capture delivery pauses.

Governs: `scripts/dictation-phrases/clips.ts`

### Phrase clips carry silence padding for the dictation engine

In scripts/dictation-phrases/clips.ts, CLIP_PAD_SECONDS pads every clip cut by cutClip with silence so the dictation engine sees a line start and a line end. Without the padding, cleanly cut clips give the engine no boundary signal and the phrase lane measures cuts rather than dictation.

Governs: `scripts/dictation-phrases/clips.ts`

### Quiet phrase clips are treated as probably silent

In scripts/dictation-phrases/clips.ts, SILENT_PEAK is the loudest-sample share of full scale under which a clip is probably silence. scripts/dictation-phrases/record.ts uses it to warn that a take sounds silent, and treating the threshold as a certainty or changing its scale would misclassify quiet speech.

Governs: `scripts/dictation-phrases/clips.ts`

### Context spike carrier sentences are synthetic, never recorded lines

In scripts/dictation-phrases/passages.ts, CARRIERS holds sentences that carry a name the way a Book does in running text, never the recorded phrase lines. Using the recorded lines would let the context biasing spike measure text the recorder already produced instead of how a passage carries names.

Governs: `scripts/dictation-phrases/passages.ts`

### Written forms repeat until they outrank the passage

In scripts/dictation-phrases/passages.ts, formsRepeat repeats the Dictation Vocabulary written forms one more time than the most any long word of five letters or more occurs in the passage. setContext keeps the terms a passage leans on hardest when it caps its list, so repeating fewer times would let the passage's own terms outrank the forms being tested.

Governs: `scripts/dictation-phrases/passages.ts`

### Multilingual phrase runs are named with a language suffix

In scripts/dictation-phrases/report.ts, languageRuns gives a multilingual model one run per language with the id suffixed by language, while a single-language model keeps its id. That suffixed name is the one the native lanes write transcripts under, so renaming a run would make scripts/dictation-phrases/score.ts fail to find its transcripts.

Governs: `scripts/dictation-phrases/report.ts`

### The editor highlight budget is checked at p99

In scripts/editor-highlights-bench-budget.mjs, BUDGETS_MS sets the keystroke budget at the 16 ms frame interval and the highlight update budget at the 10 ms main-thread budget from issue 401. The check reads p99 because Vitest bench reports no p95 field, so the percentile being gated is a tooling constraint rather than a free choice.

Governs: `scripts/editor-highlights-bench-budget.mjs`

### The highlight budget measures host share because jsdom overstates the pass

In scripts/editor-highlights-bench-budget.mjs, the highlight update budget covers the host share of the update because jsdom overstates the getContent DOMPurify pass by about fifteen times. The end-to-end update is therefore measured in the frames bench from issue 403, and gating the jsdom number would fail or pass the budget on a measurement the browser never produces.

Governs: `scripts/editor-highlights-bench-budget.mjs`

### Prefixed Plugin bullets may name Plugin features in the Release Notes eval

In scripts/eval-release-notes.mjs, a bullet carrying a Plugin prefix may name that Plugin's own feature because the eval exists to catch those words in bullets presented as Maibuk changes. PLUGIN_WORDS includes the irregular plurals shelves and stopwatches so the unprefixed-bullet check catches them, and exempting unprefixed bullets would defeat the check.

Governs: `scripts/eval-release-notes.mjs`

### The Release Notes eval generates sections through the release bash functions

In scripts/eval-release-notes.mjs, GENERATE_SCRIPT sources scripts/lib/changelog.sh, the same bash functions the release uses, so an eval failure means the release path would fail too. bash -c sets $0 to the next argument, making the range $1 and the run $2, and extract_changelog_section takes its text as an argument rather than on stdin. The exit guard on the model call keeps a failed call from looking like an empty pass.

Governs: `scripts/eval-release-notes.mjs`

### The Release Notes eval is paid and local only

In scripts/eval-release-notes.mjs, the eval calls the configured model three times on each of three ranges and scores each section with the same checker releases use. It never runs in CI because every run is paid model use, so an automated pipeline would spend API credit to re-score generated prose.

Governs: `scripts/eval-release-notes.mjs`

### Runtime checksums digest as base64 big-endian bytes

In scripts/fetch-dictation-runtime.d.mts, Crc32c.digestBase64 returns base64 of the four big-endian CRC bytes because that is the format the dictation catalog stores. Digesting in another encoding breaks checksum comparison against the catalog even when the CRC value itself is right.

Governs: `scripts/fetch-dictation-runtime.d.mts`

### The postinstall path in scripts/fetch-dictation-runtime.mjs warns instead of failing pnpm install

postinstall in scripts/fetch-dictation-runtime.mjs runs during pnpm install so a fresh clone or worktree can typecheck and build, because moonshine-wasm resolves to vendor/moonshine/wasm through tsconfig.json paths and vite.config.ts aliases. A failed download warns and lets the install finish because installs run on offline machines and mirrors, and failing there would block every install on a runtime that pnpm fetch:dictation can fetch later. Removing it leaves fresh checkouts unable to typecheck or build Dictation.

Governs: `scripts/fetch-dictation-runtime.d.mts`, `scripts/fetch-dictation-runtime.mjs`

### createCrc32c in scripts/fetch-dictation-runtime.mjs is incremental for chunk by chunk download checks

createCrc32c in scripts/fetch-dictation-runtime.mjs returns update and digestBase64 so a download is checked chunk by chunk as it arrives in downloadToFile. A one shot checksum would force buffering a whole model file before verification. Replacing the incremental factory breaks that streaming check or raises the memory the fetch script needs per file.

Governs: `scripts/fetch-dictation-runtime.mjs`

### Dictation runtimes are fetched as SHA-256 pinned vendor tarballs instead of the npm Moonshine package

scripts/fetch-dictation-runtime.mjs downloads the Moonshine runtimes into vendor/moonshine/ pinned by SHA-256 and never commits vendor/. The npm package @moonshine-ai/moonshine-wasm@0.1.5 is rejected because it was built from an older core that rejects current model files and has no Spanish. The --web mode fetches only the WASM runtime that pnpm build:web needs so hosts that run only that script can build. Reversing this breaks Spanish Dictation, current model compatibility, or those web builds.

Governs: `scripts/fetch-dictation-runtime.mjs`

### digestBase64 in scripts/fetch-dictation-runtime.mjs encodes the CRC32C as base64 of four big-endian bytes

The digestBase64 method returned by createCrc32c in scripts/fetch-dictation-runtime.mjs encodes the four CRC32C bytes big-endian in base64, which is the format the catalog.json checksums use. fetchCatalogFiles in the same file compares that string with file.checksum.value for every catalog model file. Changing the byte order or encoding makes valid downloads fail checksum verification.

Governs: `scripts/fetch-dictation-runtime.mjs`

### The CRC32C code in scripts/fetch-dictation-runtime.mjs mirrors src/features/dictation/crc32c.ts

CRC32C_TABLE and createCrc32c in scripts/fetch-dictation-runtime.mjs mirror src/features/dictation/crc32c.ts and stay dependency free. Mirroring keeps the fetch script runnable as plain Node while the app checksum and the script checksum stay byte identical against catalog values from Moonshine. Changing one copy without the other makes catalog verification reject valid model files or accept files under the wrong checksum.

Governs: `scripts/fetch-dictation-runtime.mjs`

### MIGRATIONS in scripts/fetch-sync-server.mjs lists every maibuk-sync migration in order at the pinned commit

MIGRATIONS in scripts/fetch-sync-server.mjs lists every file in maibuk-sync pb_migrations at MAIBUK_SYNC_COMMIT in order with a SHA-256 digest per file. fetchMigrations in the same file verifies each downloaded file against its digest before the E2E Sync lane runs PocketBase against them. Omitting a file or reordering the list gives the lane a schema that differs from the pinned maibuk-sync commit.

Governs: `scripts/fetch-sync-server.mjs`

### The sync server fetch in scripts/fetch-sync-server.mjs pins PocketBase and maibuk-sync migrations to the deployed versions

scripts/fetch-sync-server.mjs downloads PocketBase 0.25.0 into vendor/sync-server/ because that is the version the maibuk-sync Dockerfile deploys for the E2E Sync lane. Migrations come from maibuk-sync at MAIBUK_SYNC_COMMIT one raw file at a time, each checked against its own digest, because GitHub tarballs are not byte-stable while raw files are. Fetching a tarball or another version makes the local sync server differ from the deployed server the lane is meant to reproduce.

Governs: `scripts/fetch-sync-server.mjs`

### unzip in scripts/fetch-sync-server.mjs uses tar on Windows and unzip elsewhere

unzip in scripts/fetch-sync-server.mjs runs tar on win32 and unzip on other platforms. unzip ships with macOS and most Linux, while the tar from bsdtar on Windows 10 and later reads zip files. Using unzip everywhere breaks the sync server fetch on Windows, and assuming one extractor exists everywhere breaks hosts without it.

Governs: `scripts/fetch-sync-server.mjs`

### Pins both Dictation catalog sources and hand verifies vendored sherpa files

scripts/gen-dictation-catalog.mjs regenerates src/features/dictation/catalog.json from Moonshine metadata at a pinned release tag and from sherpa-onnx and TinyASR files pinned by Hugging Face commit. measure in the same file hashes such a file from vendor/moonshine/models/<id>/<name> when that copy exists and streams it from its URL otherwise. Sizes are cross-checked against the remote Content-Length when a copy is hand-verified, so an unverified local copy cannot silently set the catalog size.

Governs: `scripts/gen-dictation-catalog.mjs`

### The catalog generated by scripts/gen-dictation-catalog.mjs is formatted with Biome

The catalog write path in scripts/gen-dictation-catalog.mjs runs Biome format on src/features/dictation/catalog.json after JSON.stringify. Biome folds short arrays onto one line, which is the layout the repo lints against. Skipping the format step leaves generated catalog diffs that fail the repo formatting checks.

Governs: `scripts/gen-dictation-catalog.mjs`

### Runs as plain Node instead of through tsx

scripts/generate-lucide-icon-names.mjs imports dynamicIconImports from lucide-react/dynamic under plain Node. The Lucide package ships that map only as ESM, which tsx CJS interop misreads. Moving the script to tsx like the other generators breaks icon name generation or reads the wrong map.

Governs: `scripts/generate-lucide-icon-names.mjs`

### latestShardReports in scripts/latest-shard-reports.mjs selects the newest attempt per shard

latestShardReports in scripts/latest-shard-reports.mjs picks the newest vitest-blob-<shard>-attempt-<n> folder per shard for the coverage merge. A GitHub Actions re-run of failed jobs uploads a second report for the re-run shard, and the merge must read that report instead of the failed one it replaces. Selecting the first or any attempt merges the failed shard report and loses the re-run coverage.

Governs: `scripts/latest-shard-reports.mjs`

### Counts Biome findings from the JSON summary because --error-on-warnings ignores infos

scripts/lint.mjs runs Biome lint, format, and assist checks and fails on any error, warning, or info. biome check --error-on-warnings exits 0 on infos, so lintFindings in the same file reads the JSON summary and a finding reruns Biome with the default reporter for a readable report. Trusting the exit code alone lets info findings pass pnpm lint.

Governs: `scripts/lint.mjs`

### The Filter bench budget in scripts/notes-filter-bench-budget.mjs uses p99 because Vitest bench reports no p95

scripts/notes-filter-bench-budget.mjs checks the Filter bench against the budget in BUDGETS_MS and exits non-zero when a p99 budget is missed or a budgeted benchmark did not run. Vitest bench reports no p95 field, so checkBudgets in the same file uses p99 instead. Reading a p95 field that the report never contains makes the budget check fail benchmarks it cannot measure.

Governs: `scripts/notes-filter-bench-budget.mjs`

### The Command Palette bench budget in scripts/palette-bench-budget.mjs uses p99 because Vitest bench reports no p95

scripts/palette-bench-budget.mjs checks the Command Palette search bench against the budget in BUDGETS_MS and exits non-zero when a p99 budget is missed or a budgeted benchmark did not run. Vitest bench reports no p95 field, so checkBudgets in the same file uses p99, and p99 under 16 is stricter than the spec p95 under 16. Replacing the p99 check with a missing p95 field makes the budget check fail benchmarks it cannot measure.

Governs: `scripts/palette-bench-budget.mjs`

### checkConformanceGate in scripts/plugin-conformance-gate.mjs validates a committed Windows Frame record when one is present

The Windows slot handling in checkConformanceGate in scripts/plugin-conformance-gate.mjs validates a committed platforms.windows record and adds no problem when the slot is absent. A malformed committed record would otherwise teach CI to trust a slot that the app then reads on Windows. Skipping validation lets a bad Windows record pass the gate, while requiring the slot breaks the gate before any manual Windows run exists.

Governs: `scripts/plugin-conformance-gate.mjs`

### checkWindowsFrameRecord in scripts/plugin-conformance-gate.mjs accepts a genuine failure as a well-formed record

checkWindowsFrameRecord in scripts/plugin-conformance-gate.mjs returns problems for a platforms.windows slot and treats an empty array as well-formed. A record is well-formed whether it passed or failed because it carries exit 0 or 1, so a genuine failure remains a valid audit record that must name every audit field and list all WINDOWS_FRAME_CHECK_IDS. Requiring a pass would make a failing Windows Frame run unrecordable and hide it from the audit trail.

Governs: `scripts/plugin-conformance-gate.mjs`

### GATE_RESULTS_PATH in scripts/plugin-conformance-gate.mjs pins the gate to the committed conformance results

GATE_RESULTS_PATH in scripts/plugin-conformance-gate.mjs points at docs/research/plugins-conformance.results.json, the committed results the gate pins Cargo.lock against. A Tauri or wry bump cannot merge without a fresh pnpm conformance:plugins run that refreshes that file. Pointing the gate at regenerated or uncommitted results lets a bump pass without a recorded conformance run on the new versions.

Governs: `scripts/plugin-conformance-gate.mjs`

### GATED_PACKAGES in scripts/plugin-conformance-gate.mjs contains only the tauri and wry runtime packages

GATED_PACKAGES in scripts/plugin-conformance-gate.mjs lists only tauri and wry, the packages whose versions the conformance results pin. Packages such as tauri-build and tauri-plugin-* share the tauri- prefix but are not the Tauri runtime. Matching by prefix pins the gate to build and plugin packages and makes the version check fail or pass for the wrong packages.

Governs: `scripts/plugin-conformance-gate.mjs`

### readCargoLockVersions in scripts/plugin-conformance-gate.mjs throws when a gated package appears twice

readCargoLockVersions in scripts/plugin-conformance-gate.mjs maps a gated package missing from Cargo.lock to null and throws when a gated package appears with two versions. The lock is inconsistent in the second case and the gate cannot tell which version the conformance results pinned. Picking one of the two versions lets the gate pass against a lockfile that does not name a single runtime version.

Governs: `scripts/plugin-conformance-gate.mjs`

### scriptDir in scripts/plugin-conformance-gate.mjs avoids new URL with import.meta.url under Vite

scriptDir in scripts/plugin-conformance-gate.mjs uses import.meta.dirname with a fileURLToPath fallback for Node older than 20.11. Vite does not rewrite import.meta.dirname, while it turns new URL with import.meta.url into an asset reference that the Node URL parser rejects. Using the URL form breaks the gate when Vite processes the module, and dropping the fallback breaks the CLI directly on older Node.

Governs: `scripts/plugin-conformance-gate.mjs`

### The Plugin conformance gate in scripts/plugin-conformance-gate.mjs pins Cargo.lock to the recorded Tauri and wry versions

checkConformanceGate in scripts/plugin-conformance-gate.mjs fails while src-tauri/Cargo.lock names Tauri or wry versions other than the ones in the recorded conformance results. The recorded results are valid only on the Tauri and wry versions they were measured on, so a bump cannot merge without a fresh pnpm conformance:plugins run. Dropping the gate lets results measured on one engine version stand in for another.

Governs: `scripts/plugin-conformance-gate.mjs`

### The Plugin start bench budget in scripts/plugin-start-bench-budget.mjs uses p99 because Vitest bench reports no p95

scripts/plugin-start-bench-budget.mjs checks the Plugin start bench against the budget in BUDGETS_MS and exits non-zero when a p99 budget is missed or a budgeted benchmark did not run. Vitest bench reports no p95 field, so checkBudgets in the same file uses p99, and p99 under 10 is stricter than the spec p95 under 10 ms. Replacing the p99 check with a missing p95 field makes the budget check fail benchmarks it cannot measure.

Governs: `scripts/plugin-start-bench-budget.mjs`

### isBuiltInPlugin in scripts/plugin/builtin.ts defines a Built-in by checkout location and manifest id

isBuiltInPlugin in scripts/plugin/builtin.ts treats a Plugin as a Built-in only when its folder sits directly under <maibukRoot>/plugins and the folder name equals the id in its manifest.json. Any other folder, including one elsewhere, one whose name differs from the id, or one with no readable manifest, is a third-party Plugin and keeps the external rules. The module imports no @/ code so any plugin:* tooling module can use the same detection. Relaxing the location or name rule applies Built-in handling to third-party Plugins or the reverse.

Governs: `scripts/plugin/builtin.ts`

### CheckStep.run in scripts/plugin/cli.ts reports step failure by result instead of throwing

CheckStep in scripts/plugin/cli.ts defines run to return a StepResult and never throw for a step failure, only for a programming error. runCheck in the same file can then report a failed step as FAIL with its details and stop the check at that step. Throwing for an ordinary failure turns a reported Plugin problem into an uncontrolled error path in the CLI.

Governs: `scripts/plugin/cli.ts`

### Owns exit codes and output while Plugin steps only report results

The plugin:* CLI in scripts/plugin/cli.ts runs steps that report { ok, details } and never call process.exit, while runCheck owns printing and exit code 0 or 1 and parseCommand stays a standalone argument parser. That split keeps a failing step testable without a real toolchain because runCheck takes the steps and the log line. The Plugin path resolves against INIT_CWD, which pnpm sets to the folder the author typed the command in, falling back to process.cwd(), so pnpm plugin:check ../my-plugin works from outside the checkout. Letting steps exit or resolving against the checkout cwd breaks that invocation and its tests.

Governs: `scripts/plugin/cli.ts`

### The configs command in scripts/plugin/cli.ts runs before the manifest check in main

The configs branch in main in scripts/plugin/cli.ts runs before the manifest.json existence check. configs only generates the editor TypeScript configs, and the template setup command runs it right after writing maibuk.local.json. Moving the manifest check ahead of configs breaks that setup ordering for a folder whose manifest is not the configs command concern.

Governs: `scripts/plugin/cli.ts`

### External Plugin tooling in scripts/plugin/config.ts resolves a Plugin's own dependencies first and pins React to Maibuk's single copy

scripts/plugin/config.ts keeps external Plugin resolution split three ways. A Plugin resolves its own dependencies from its own node_modules first, React always resolves to Maibuk's one copy so a renderer never loads two Reacts, and the test-only fallback serves only packages a Plugin never installs itself. The module also imports no @/ code, so the E2E global setup running under Playwright's JSON-refusing ESM loader can import it.

Governs: `scripts/plugin/config.ts`

### externalAliases in scripts/plugin/config.ts orders aliases most specific first

externalAliases in scripts/plugin/config.ts returns Vite aliases ordered most specific first because the first matching entry wins. The @ alias exists so the SDK and test kit's own @/ imports resolve, never a Plugin's own, and a Plugin importing @/... itself is refused by the import-boundary check rather than by resolution. Reordering the table lets a broad entry shadow a specific SDK or React pin.

Governs: `scripts/plugin/config.ts`

### JEST_DOM_VITEST_TYPES in scripts/plugin/config.ts points at a declaration file path instead of a types entry

scripts/plugin/config.ts sets JEST_DOM_VITEST_TYPES to the jest-dom Vitest declaration file inside Maibuk's node_modules. Maibuk's own suite loads the same declarations through src/test/setup.ts, which a Plugin program never includes. A types entry cannot work because a Plugin has no such node_modules package and TypeScript paths do not apply to types.

Governs: `scripts/plugin/config.ts`

### MIRRORED_COMPILER_OPTIONS in scripts/plugin/config.ts mirrors Maibuk compilerOptions

MIRRORED_COMPILER_OPTIONS in scripts/plugin/config.ts mirrors the compilerOptions in Maibuk's own tsconfig.json. A Plugin therefore typechecks and edits under the same rules as the checkout. Letting the mirrored set drift changes strictness and module rules for Plugin code only.

Governs: `scripts/plugin/config.ts`

### pluginPaths in scripts/plugin/config.ts pins React declarations from @types with per-subpath entries

In the pluginPaths function in scripts/plugin/config.ts, React and test-only packages pin to Maibuk's copy. React ships no declarations of its own, so they come from @types/react and @types/react-dom, and react/jsx-runtime and react-dom/client need their own path entries because a bare react path does not cover subpaths. Dropping the subpath entries leaves those imports unresolved in typechecking.

Governs: `scripts/plugin/config.ts`

### pluginPaths in scripts/plugin/config.ts sends the catch-all path to the Plugin node_modules first

The catch-all * path in pluginPaths in scripts/plugin/config.ts points at the Plugin's own node_modules first. When that misses, TypeScript falls back to ordinary node resolution, so deep dependencies of the SDK and test kit such as PostCSS lib/tokenize still resolve through their exports maps from the Maibuk checkout. Pointing the catch-all at Maibuk first would shadow the Plugin's own packages.

Governs: `scripts/plugin/config.ts`

### SDK subpaths in scripts/plugin/config.ts map by name in Vite and by file with extension in TypeScript paths

In scripts/plugin/config.ts, SDK_SUBPATHS carries both a name and a file for each public SDK subpath. Vite aliases use the name to reach the plugin-sdk folder, while TypeScript paths use the file with its real extension. Reversing the two forms breaks one of the two resolvers.

Governs: `scripts/plugin/config.ts`

### TEST_FALLBACK_PACKAGES in scripts/plugin/config.ts lists React for subpaths the alias does not cover

scripts/plugin/config.ts lists react and react-dom in TEST_FALLBACK_PACKAGES even though externalAliases pins React first. The listing lets a React subpath that the alias table does not cover still resolve from Maibuk's node_modules during tests. Removing React from the list breaks those uncovered subpaths.

Governs: `scripts/plugin/config.ts`

### testFallbackResolver in scripts/plugin/config.ts defers to normal resolution before falling back

testFallbackResolver in scripts/plugin/config.ts runs with enforce pre and defers through skipSelf whenever the normal pipeline already resolves a specifier. Only a specifier the allowlist owns and normal resolution misses falls back to Maibuk's checkout. Dropping the deferral lets Maibuk's copy shadow a Plugin's own node_modules.

Governs: `scripts/plugin/config.ts`

### tsconfigForCheck in scripts/plugin/config.ts includes Maibuk ambient declarations and absolute paths

tsconfigForCheck in scripts/plugin/config.ts builds the check config from Maibuk's compiler options and paths, every TypeScript file under the Plugin root, and Maibuk's ambient declarations from src/vite-env.d.ts and src/types. That typing keeps import.meta.env and the PostCSS tokenizer module identical to the checkout. TypeScript 7 removed baseUrl, so the paths are absolute.

Governs: `scripts/plugin/config.ts`

### tsconfigPaths in scripts/plugin/config.ts keeps jest-dom matcher types through files

tsconfigPaths in scripts/plugin/config.ts builds the editor config with pluginPaths, types, and a files entry naming the jest-dom Vitest matcher declarations. TypeScript 7 removed baseUrl, so paths stay absolute without it. The files entry is not overridden when a Plugin tsconfig.json sets its own include, so the matcher types stay in the editor program.

Governs: `scripts/plugin/config.ts`

### listFiles and TEST_FILE_PATTERN in scripts/plugin/files.ts are the one shared walker and test pattern

scripts/plugin/files.ts holds the one directory walker and one test-file pattern for Plugin tooling. The import boundary, the layout check, and the packer therefore agree on which files a Plugin has and which of them are tests. The module is a leaf with no @/ import and no dependency, so any tooling module can use it.

Governs: `scripts/plugin/files.ts`

### listFiles in scripts/plugin/files.ts returns sorted forward-slash paths and prunes large trees

listFiles in scripts/plugin/files.ts returns every file under a directory as forward-slash relative paths, sorted. A directory named in prune, and a root-level scripts folder when pruneRootScripts is set, is never descended into, so a repo with a large node_modules lists fast. Dropping the pruning makes listing a Plugin repo with installed dependencies slow.

Governs: `scripts/plugin/files.ts`

### checkImportBoundary in scripts/plugin/import-boundary.ts enforces the third-party Plugin import boundary

checkImportBoundary in scripts/plugin/import-boundary.ts allows a non-test source file only relative imports inside the Plugin folder, @maibuk/plugin-sdk with one safe subpath segment, or a bare npm package. The test kit and Node builtins are allowed only in test files, and the bare maibuk package and checkout-reaching relatives are refused. A Built-in may also import @/plugin-sdk in shipped files and any @/... module in its test files, and the specifier extraction mirrors plugins/maibuk-echoes/import-boundary.test.ts while tracking line numbers.

Governs: `scripts/plugin/import-boundary.ts`

### PRUNED_DIRECTORIES in scripts/plugin/import-boundary.ts leaves scripts pruning to the root only

PRUNED_DIRECTORIES in scripts/plugin/import-boundary.ts names the directories the walk never descends into. The root-level scripts folder is deliberately absent from the set because listFiles prunes it at the root only through pruneRootScripts. Adding scripts to the set would prune nested scripts folders the boundary must still scan.

Governs: `scripts/plugin/import-boundary.ts`

### checkFolderLayout and checkPackageLayout in scripts/plugin/layout.ts apply one layout rule set to a folder and its zip

scripts/plugin/layout.ts applies the same layout rules to a built folder and to its zip, which is what an author installs. manifest.json sits at the root, every declared file is present, and no source file, source map, test file, node_modules content, or caller-forbidden absolute path ships. The declared files are the manifest entry, each page frame, and sidebar or toolbar icons that are relative svg paths rather than Lucide icon names.

Governs: `scripts/plugin/layout.ts`

### LayoutManifest in scripts/plugin/layout.ts names only the relative-file manifest fields

LayoutManifest in scripts/plugin/layout.ts names only the manifest fields the layout check reads, while the full PluginManifest type lives in src/features/plugins/types.ts. Naming every relative-file field here keeps the check from pulling in the manifest schema. Importing the full schema would couple this tooling check to validation code it does not need.

Governs: `scripts/plugin/layout.ts`

### PACKAGE_MTIME in scripts/plugin/package.ts uses the ZIP epoch built in local time

PACKAGE_MTIME in scripts/plugin/package.ts is one fixed modification time for every packaged entry, built as new Date(1980, 0, 1) in local time. A date before 1980 sits outside the ZIP format range, and building it in local time keeps the stored fields identical whatever the machine timezone is. A UTC-built epoch shifts the stored fields by timezone and breaks byte-identical output.

Governs: `scripts/plugin/package.ts`

### packagePlugin in scripts/plugin/package.ts produces byte-identical zips for identical folders

packagePlugin in scripts/plugin/package.ts packs a built folder into the zip an author installs, with files at the zip root sorted by path and manifest.json beside the entry. Every entry carries one fixed time, so two runs over the same folder produce byte-identical bytes and a diff between releases means a real change. The zip parent directory is created when missing.

Governs: `scripts/plugin/package.ts`

### A Plugin tooling step detects a Built-in when the caller does not say

In scripts/plugin/steps.ts, PluginStepContext.builtIn is optional and isBuiltIn falls back to isBuiltInPlugin(context.pluginRoot, context.maibukRoot) when it is absent. Direct callers that pass only the two roots keep working through that detection, so making builtIn required would break them.

Governs: `scripts/plugin/steps.ts`

### CHECK_ORDER in scripts/plugin/steps.ts is the plugin check step order

CHECK_ORDER in scripts/plugin/steps.ts lists the plugin:check order as build, validate, typecheck, lint, test, boundary, package, and layout. The CLI prints and dispatches by this order, so the constant lives with the steps that implement it. Reordering it changes which failure a check reports first and can run a step before its inputs exist.

Governs: `scripts/plugin/steps.ts`

### runNode in scripts/plugin/steps.ts runs package bins through process.execPath instead of the .bin shim

runNode in scripts/plugin/steps.ts runs a package JavaScript bin as process.execPath followed by the bin path and arguments. The node_modules/.bin shim is a shell script on POSIX and a .cmd file on Windows, and going through it would reintroduce a shell. Dropping the execPath form reintroduces shell quoting and breaks paths with spaces.

Governs: `scripts/plugin/steps.ts`

### testStep in scripts/plugin/steps.ts defines __APP_VERSION__ for the external Vitest run

In testStep in scripts/plugin/steps.ts, the external Vitest run defines __APP_VERSION__ from the checkout package.json version. The test kit reaches Maibuk modules that read __APP_VERSION__, which Maibuk's own Vite config defines. Omitting the define leaves those modules reading an undefined value.

Governs: `scripts/plugin/steps.ts`

### testStep in scripts/plugin/steps.ts disables Node webstorage so jsdom keeps localStorage

In testStep in scripts/plugin/steps.ts, the external Vitest run passes --no-experimental-webstorage in execArgv. Node 26's own localStorage global is undefined without a storage file and hides the jsdom localStorage the setup expects. Dropping the flag leaves tests reading the broken Node global instead of jsdom's.

Governs: `scripts/plugin/steps.ts`

### testStep in scripts/plugin/steps.ts passes Vitest options as Vite overrides to createVitest

In testStep in scripts/plugin/steps.ts, the run options, plugins, and server.fs.allow pass as the Vite overrides argument to createVitest, with the test options nested inside. Vitest reads test options, plugins, and server.fs.allow from the Vite config rather than from its first argument, and test.alias is what Vitest turns into resolve.alias. Passing them in the first argument leaves the run without the intended config.

Governs: `scripts/plugin/steps.ts`

### testStep in scripts/plugin/steps.ts runs Built-in tests through the repo vitest config

In testStep in scripts/plugin/steps.ts, a Built-in runs through the repo vitest config from the repo root with the Plugin folder as filter. The @/ alias and repo defines such as __APP_VERSION__ then resolve as they do for the rest of the suite, with no duplicated settings. A separate config would let Built-in tests resolve modules differently from the suite.

Governs: `scripts/plugin/steps.ts`

### testStep in scripts/plugin/steps.ts sets NODE_ENV to test outright for the Built-in run

In the Built-in branch of testStep in scripts/plugin/steps.ts, NODE_ENV is set to test outright in the environment passed to Vitest. A Vite build in the build step leaves NODE_ENV as production, and Vitest needs test mode here. Defaulting instead of setting outright lets the production value leak into the test run.

Governs: `scripts/plugin/steps.ts`

### testStep in scripts/plugin/steps.ts sets NODE_ENV to test outright for the external run

In the external branch of testStep in scripts/plugin/steps.ts, process.env.NODE_ENV is set to test outright before createVitest runs. A Vite build leaves NODE_ENV as production, which makes the jsdom client environment externalize Node builtins and breaks the setup file. Defaulting instead of setting outright lets that production value break the external test run.

Governs: `scripts/plugin/steps.ts`

### testStep in scripts/plugin/steps.ts uses the suite test timeout for external Plugin tests

In testStep in scripts/plugin/steps.ts, testTimeout and hookTimeout use TEST_TIMEOUT_MS from src/test/time-budget. Maibuk's setup file fails a test whose timeout is not the suite timeout. A different timeout makes the external run fail tests that pass in the checkout suite.

Governs: `scripts/plugin/steps.ts`

### typecheckStep in scripts/plugin/steps.ts typechecks a Built-in under the repo tsconfig

In typecheckStep in scripts/plugin/steps.ts, a Built-in typechecks under the repo tsconfig.json from the Maibuk checkout. The @/ alias therefore resolves exactly as the checkout resolves it, with no duplicated settings. Generating a separate config for a Built-in would let its resolution drift from the checkout.

Governs: `scripts/plugin/steps.ts`

### Any unmeasured Plugins bench entry forces exit code 2

PluginsBenchReport.unmeasured in scripts/plugins-bench-budget.d.mts lists the reasons the runner could not measure. Any entry forces exit code 2 in checkBudgets in scripts/plugins-bench-budget.mjs, which splits a measurement failure from a budget miss at exit 1, so an unmeasured lane never reads as a pass or a budget miss.

Governs: `scripts/plugins-bench-budget.d.mts`

### build and note in PluginsBenchReport in scripts/plugins-bench-budget.d.mts belong to the WebKitGTK lane only

In PluginsBenchReport in scripts/plugins-bench-budget.d.mts, build names the native build profile the WebKitGTK lane measured, either debug or release. The note field carries that lane's own statement that its samples come from synthetic in-app events with no Playwright. Both fields are absent for the Chromium lane.

Governs: `scripts/plugins-bench-budget.d.mts`

### Echoes highlight fields in PluginsBenchReport in scripts/plugins-bench-budget.d.mts are Chromium lane only

In PluginsBenchReport in scripts/plugins-bench-budget.d.mts, echoHighlightUpdate, echoWorkerRecompute, and echoRefreshLatency are the Echoes highlight rows measured on the Chromium lane only. They cover the host share of one highlight update, Echoes own Worker recompute, and the keystroke-to-decoration refresh latency. The fields are absent on the WebKitGTK lane, which does not produce them.

Governs: `scripts/plugins-bench-budget.d.mts`

### BUDGETS in scripts/plugins-bench-budget.mjs are frozen and not configurable

BUDGETS in scripts/plugins-bench-budget.mjs holds the frozen Plugins bench budgets and is built with Object.freeze. The budgets are not configurable at runtime, so a lane cannot pass by loosening its own limits. Making them adjustable at run time defeats the frozen budget check.

Governs: `scripts/plugins-bench-budget.mjs`

### checkBudgets in scripts/plugins-bench-budget.mjs gives cannot-measure precedence over a miss

In checkBudgets in scripts/plugins-bench-budget.mjs, cannot-measure reasons take precedence over a budget miss when the exit code is computed. An incomplete report therefore never reads as a pass or a fail, and each reason names what is missing. Reporting a miss first would fail a lane that never measured the budget at all.

Governs: `scripts/plugins-bench-budget.mjs`

### checkBudgets in scripts/plugins-bench-budget.mjs requires Echoes rows only for the chromium engine

In checkBudgets in scripts/plugins-bench-budget.mjs, the Echoes highlight rows are required and reported only when report.engine is chromium. The WebKitGTK lane drives the native binary and does not produce those rows. Requiring them on WebKitGTK would mark every native run as unmeasured.

Governs: `scripts/plugins-bench-budget.mjs`

### echoRefreshLatencyP95Ms in scripts/plugins-bench-budget.mjs budgets debounce plus Worker recompute

echoRefreshLatencyP95Ms in scripts/plugins-bench-budget.mjs is 350. The value budgets spell check's 300 ms debounce plus the 50 ms Echoes Worker budget in sequence. Raising one part without the other leaves the refresh latency budget either unreachable or meaningless.

Governs: `scripts/plugins-bench-budget.mjs`

### checkPrTitle in scripts/pr-title-check.mjs requires a Conventional Commit title because squash merges use it as the subject

checkPrTitle in scripts/pr-title-check.mjs requires a Conventional Commit title because a squash merge uses the PR title as the commit subject. The type is required, a Built-in Plugin scope is its id without the maibuk- prefix, and the plugins scope names the Plugin system, so a subject naming a Built-in Plugin there would mislabel that Plugin's work. Loosening the rule writes a mislabeled subject into history.

Governs: `scripts/pr-title-check.mjs`

### control in ReaderBenchReport in scripts/reader-bench-budget.d.mts is a Reader-disabled Settings visit

In ReaderBenchReport in scripts/reader-bench-budget.d.mts, control is the Reader-disabled visit: an in-app visit to Settings and back with the same sampling as the Reader visits. The comparison only isolates Reader cost when the control visit samples the same way. Changing the visit or its sampling changes what the growth numbers subtract.

Governs: `scripts/reader-bench-budget.d.mts`

### shelf in ReaderBenchReport in scripts/reader-bench-budget.d.mts measures the 500-Document Shelf paint

In ReaderBenchReport in scripts/reader-bench-budget.d.mts, shelf records the 500-Document Shelf paint from Worker open to the first painted grid. The document count and the interval endpoints define the measurement the budget gates on. Measuring to a later paint or with a different shelf size budgets a different task.

Governs: `scripts/reader-bench-budget.d.mts`

### A start-up or heap delta counts as Reader's only when it exceeds the larger of a percentage of the baseline and an absolute floor

In scripts/reader-bench-budget.mjs, NOISE applies the same rule the Plugins bench uses for its launch deltas in scripts/plugins-bench-budget.mjs. A delta must exceed both a percentage of the baseline and an absolute floor, taking the larger, so small absolute noise on a small baseline does not pass as Reader cost. Using only one bound either flags noise or misses real growth on a large baseline.

Governs: `scripts/reader-bench-budget.mjs`

### attributeLongTasks credits iframe tasks to Reader only when every iframe is Reader's, and host tasks only during a Reader action window

In scripts/reader-bench-budget.mjs, attributeLongTasks credits an iframe-attributed task to Reader only when every iframe in the page is Reader's, so the task is the Reader Frame's or its sandbox host's work such as pdf.js rendering, EPUB parsing, or search. It credits a host-window task only when it overlaps a Reader action window, because the bench does nothing else on the host during an action and the host main thread is then busy with Reader's Plugin host code. The Worker's own work never appears here, because a Worker task is not a main-thread task.

Governs: `scripts/reader-bench-budget.mjs`

### checkReaderTargets reports ok as null when a measure has no samples

In scripts/reader-bench-budget.mjs, checkReaderTargets checks one device's samples against READER_TARGETS by median and returns ok null for a measure with no samples. The Android lane uses it because its numbers are a device's, not the desktop bench's. Reporting null distinguishes unmeasured from pass or fail, where 0 or false would read as a verdict on data that does not exist.

Governs: `scripts/reader-bench-budget.mjs`

### Editor typing after reading may exceed its baseline p95 by at most one vsync

In scripts/reader-bench-budget.mjs, checkReaderBench allows the after-reading typing p95 to exceed the before-reading p95 by at most one refresh interval, because a p95 of frame times moves in whole refresh intervals. It prints the frames budget's own verdict beside the comparison, because on a machine already missing that budget only the comparison says whether reading moved the editor. An absolute limit alone cannot separate a slow machine from a Reader effect.

Governs: `scripts/reader-bench-budget.mjs`

### Heap growth is compared in percent, not bytes, so MEMORY_GROWTH_LIMIT is exact

In scripts/reader-bench-budget.mjs, checkReaderBench compares heap growth as a percent of Reader's own pre-open heap. Comparing in percent keeps the limit exact, so 2 MiB of 20 MiB is 10 and not 10.000001 from binary byte arithmetic. A byte comparison against a rounded limit passes or fails growth the share limit was meant to catch.

Governs: `scripts/reader-bench-budget.mjs`

### Iframe attribution in checkReaderBench requires every iframe in the page to be Reader's

In scripts/reader-bench-budget.mjs, checkReaderBench treats iframe attribution as Reader's only when every iframe in the page is Reader's, namely the Reading or Reader Frame and the Plugin's hidden sandbox host. A foreign iframe makes attribution unable to isolate Reader, so the run is unmeasured rather than credited. Crediting it anyway attributes another frame's work to Reader.

Governs: `scripts/reader-bench-budget.mjs`

### isReaderIframe recognises the Reader Frame by title and the hidden sandbox host by aria-hidden

In scripts/reader-bench-budget.mjs, isReaderIframe accepts the reader page's Frame titled Reader, which the Shelf and the open Document share since issue 944, plus the older Reading Frame. It also accepts the Plugin's hidden sandbox host, which the Plugin runtime marks inert and aria-hidden and which runs only Reader's Worker. Narrowing the check to titles alone excludes the sandbox host, so its pdf.js rendering and parsing work is no longer attributed to Reader.

Governs: `scripts/reader-bench-budget.mjs`

### LONG_TASK_MS is the Long Tasks API threshold of 50 ms

In scripts/reader-bench-budget.mjs, LONG_TASK_MS is 50 because the Long Tasks API defines a long task as a main-thread task over 50 ms. Raising or lowering it makes the no-jank gate count tasks the API does not call long, or miss tasks it does.

Governs: `scripts/reader-bench-budget.mjs`

### Page turns are timed inside the Frame with no driver round trip

In scripts/reader-bench-budget.mjs, checkReaderBench gates page turns timed inside the Frame by timeTurnInFrame, from the key to the frame after the turn settled. Timing from the driver adds a round trip to every turn, inflating the median that is gated against the absolute target in READER_TARGETS.

Governs: `scripts/reader-bench-budget.mjs`

### Reader bench gates are deltas and ratios against the same build with Reader disabled or unused

In scripts/reader-bench-budget.mjs, checkReaderBench judges Reader only against the same build with Reader disabled or unused, so every gate is a delta or ratio rather than an absolute budget. Absolute budgets would fail on a slower machine for reasons unrelated to Reader. printReaderBench returns exit code 2 when a measurement is missing, because an unmeasured run is neither a pass nor a fail.

Governs: `scripts/reader-bench-budget.mjs`

### Reader heap growth 30 s after leaving Reader may be at most one tenth of the pre-open baseline

In scripts/reader-bench-budget.mjs, MEMORY_GROWTH_LIMIT caps Reader-attributable heap growth 30 s after leaving at this share of the pre-open baseline, as measured by readerGrowthBytes. The 30 s wait lets deferred cleanup finish, and the share form scales the limit to the heap Reader started from. Comparing raw bytes instead lets a large pre-open heap hide growth that the share limit catches.

Governs: `scripts/reader-bench-budget.mjs`

### READER_TARGETS holds the absolute millisecond targets from issue 917, revised only with measurements

In scripts/reader-bench-budget.mjs, READER_TARGETS sets the absolute targets for a page turn, a Document opening to its Reading Position, and a 500-Document Shelf first paint. Issue 917 allows revising a target only with measurements. Moving a target to make a run pass hides a Reader regression instead of recording it.

Governs: `scripts/reader-bench-budget.mjs`

### readerGrowthBytes subtracts a Reader-disabled control visit and clamps the result at zero

In scripts/reader-bench-budget.mjs, readerGrowthBytes takes Reader's heap growth from before opening to 30 s after leaving minus a control visit's growth over the same window, with Reader disabled during an in-app visit to Settings and back. The control absorbs what any in-app visit leaves behind, including the app's caches and Playwright's own InjectedScript copies, which the bench creates in every frame it drives. Clamping at zero keeps a control that grows more than Reader from reading as negative Reader memory.

Governs: `scripts/reader-bench-budget.mjs`

### Shelf paint is an absolute budget, not a delta

In scripts/reader-bench-budget.mjs, checkReaderBench gates the 500-Document Shelf paint from issue 945 against an absolute target rather than a delta, unlike the gates above it. Issue 917 sets the target that the Shelf paints its first grid in under 1000 ms. A delta gate would pass a Shelf that is slow in both runs, missing the absolute target entirely.

Governs: `scripts/reader-bench-budget.mjs`

### The Books first paint is recorded in the trace but is not gated

In scripts/reader-bench-budget.mjs, checkReaderBench records the app's own first paint to Books, apart from Reader's launch scan, in the trace rather than the gates. Recording it not gated means a failing start-up gate says where the time goes. Gating it would fail the Reader verdict for app paint that Reader does not cause.

Governs: `scripts/reader-bench-budget.mjs`

### A bullet with a bad Plugin prefix is ordered as a Maibuk bullet in orderViolations

In scripts/release-notes-check.mjs, orderViolations orders a bullet with a prefix error as a Maibuk bullet, not as a Plugin bullet. The prefix error is already reported for that bullet, so ordering it as a Plugin adds a second, misleading order violation. Ordering by the intended kind instead would also let a malformed Plugin bullet pass the order check it breaks.

Governs: `scripts/release-notes-check.mjs`

### parseAvoidTerms bans only multi-word glossary Avoid phrases, never single words, qualified entries, or defined terms

In scripts/release-notes-check.mjs, parseAvoidTerms keeps glossary Avoid entries of two or more words because an Avoid word is avoided for one concept, not everywhere, so a single word is plain English somewhere else. A phrase such as context menu only ever names the concept the glossary renames, and a single word that must never appear goes in the terms file instead. Qualified entries are left out because their words are fine outside the case the glossary names, a quoted entry keeps only the quoted words, and an entry that is also a defined term is never banned.

Governs: `scripts/release-notes-check.mjs`

### Release Notes rules live in one place so release.sh and the changelog guard check the same text

scripts/release-notes-check.mjs holds the Release Notes rules so release.sh and the changelog guard check the same text instead of two copies that drift. The rules come from the release prompt and GLOSSARY.md: a bullet names its Plugin, Plugin bullets follow the Maibuk bullets in name order, and English bullets stay short and free of internal words. Duplicating the rules in each checker lets them disagree on what a valid bullet is.

Governs: `scripts/release-notes-check.mjs`

### The --banned flag in main prints the banned words without reading stdin

In scripts/release-notes-check.mjs, main handles --banned before reading any input, printing the banned words for the release prompt. Reading stdin first would leave a caller on a terminal waiting for input that never comes. The flag reads no input, so the prompt can fetch the words without a hang.

Governs: `scripts/release-notes-check.mjs`

### The search bench check uses p99 in place of the spec p95 and never moves its budgets

In scripts/search-bench-budget.mjs, checkBudgets reads the JSON the Vitest 5 json reporter wrote (through scripts/bench-report.mjs) and exits non-zero when a benchmark misses its budget for its engine or an engine's benchmark did not run. Vitest bench reports no p95 field, so the check uses p99 instead, which is stricter than the spec's p95 on 100 or more samples and the single measured total on a one-sample rebuild. Budgets never move here, so a miss goes back to the maintainer rather than being absorbed by a raised limit.

Governs: `scripts/search-bench-budget.mjs`

### ENTRANCE_RULE is the .loading-entrance rule the inline copy takes its timing from

In scripts/startup-screen.mjs, ENTRANCE_RULE names the stylesheet rule whose timing the inline copy borrows. Taking the timing from that rule means a hand-copied duration cannot drift from the screen the app shows once React is up. Copying the duration by hand into the generator lets the startup animation and the loaded animation disagree.

Governs: `scripts/startup-screen.mjs`

### renderStartupScreen keeps the logo decorative and puts the status text in a screen-reader-only span

In scripts/startup-screen.mjs, renderStartupScreen returns the inline head and the root markup for the startup screen. The visible logo is decorative, and the status span carries the screen-reader text until React replaces it with the localized one. Removing the span leaves assistive technology with no status before React loads, and announcing the logo duplicates it.

Governs: `scripts/startup-screen.mjs`

### SCREEN_TOKENS holds only the page surface and logo color tokens the first frame needs

In scripts/startup-screen.mjs, SCREEN_TOKENS limits the inlined token defaults to the page surface and the logo color. Those are the only tokens the first frame needs before the stylesheet and theme load. Omitting either one flashes the wrong background or logo color on the first frame.

Governs: `scripts/startup-screen.mjs`

### startupScreenPlugin reads its sources on every call

In scripts/startup-screen.mjs, startupScreenPlugin reads the logo, tokens, keyframes, and boot script sources on every call. Reading them per call means dev picks up edits to those sources without a Vite restart. Caching the parts when the plugin is created serves a stale first frame until the restart.

Governs: `scripts/startup-screen.mjs`

### startupStatus reads the startup status from src/locales/en.json so the copy has one source

In scripts/startup-screen.mjs, startupStatus reads the localized status the screen announces from the locale file. Reading it there keeps one source for the copy, so the pre-React text matches the localized text React later shows. Duplicating the string in the generator lets the two copies drift.

Governs: `scripts/startup-screen.mjs`

### transformIndexHtml copies the startup screen pieces from their real sources at build and dev time

In scripts/startup-screen.mjs, transformIndexHtml paints the startup screen on the first frame before any JavaScript bundle loads, for issue 624. It copies the logo, the light and dark token defaults, the logo entrance keyframes, and the loading-entrance timing out of their real sources at build and dev time, then inlines them with the boot theme script in index.html. A refactor of those sources breaks the build here instead of drifting silently, where hand-copied values would show a stale first frame.

Governs: `scripts/startup-screen.mjs`

### TEST_ROOTS mirrors the roots the fixed-wait guard scans

In scripts/test-guards.mjs, TEST_ROOTS lists src/test, plugins, and templates, the same roots the fixed-wait guard scans in src/test/unit/test-fixed-waits.test.ts. Mirroring them keeps the guard lane selecting tests from every place a test file lives. Diverging roots make the lane miss guard tests in the root the other guard still scans.

Governs: `scripts/test-guards.mjs`

### The guard lane runs beside any narrowed test run because Vitest relations through imports skip repo-reading tests

In scripts/test-guards.mjs, the guard lane selects every test whose input is files in the repo rather than the modules it imports. Vitest relates a test to a change only through imports, so a run narrowed to the touched files skips these tests and they then fail in CI on a change they read but never import. Running the lane beside any narrowed run, which takes seconds, catches that failure locally.

Governs: `scripts/test-guards.mjs`

### The stress lane runs Vitest while every core is busy, as on a shared CI runner

In scripts/test-stress.mjs, the stress lane runs Vitest while every core is busy, the way a shared CI runner is loaded. A test that waits for a fixed number of event-loop turns, or asserts before a render it triggered has committed, passes on an idle laptop and fails here, so a race shows up before CI finds it at random. Running only on an idle machine hides exactly the scheduling races the lane exists to expose.

Governs: `scripts/test-stress.mjs`

### TEST_TIMEOUT_MS is sized against CI measurements, with the Tutorial exception kept in src/test/time-budget.ts

In scripts/test-timeout.mjs, TEST_TIMEOUT_MS is one generous value that stops hung tests, sized against CI measurements rather than per-test guesses. Long sweeps are split instead of raising it, and the Tutorial run has its exception in src/test/time-budget.ts. Raising the value per file turns real hangs into long waits and hides the slowness the time budget reporter exists to surface.

Governs: `scripts/test-timeout.mjs`

### TEST_TIMEOUT_MS lives in scripts/test-timeout.mjs so vite.config.ts reads it without pulling src/ into tsconfig.node.json

In scripts/test-timeout.mjs, the suite timeout sits outside src/ so vite.config.ts can read it without pulling src/ into tsconfig.node.json, for the same reason as scripts/dev-server.mjs. src/test/time-budget.ts re-exports it beside the rest of the time budget and explains the value. Moving the value into src/ forces the Vite config into the app tsconfig project.

Governs: `scripts/test-timeout.mjs`

### bundlePolyfills bundles the polyfills as one classic script with no exports

In scripts/vendor-reader.mjs, bundlePolyfills writes the polyfill entry for the vendored pdf.js and bundles it into one classic script with no exports. The script runs as the head of both the pdf.js core classic script and the display module, installing the polyfills before either source runs. Building it as a module with exports breaks that prepend, because the host sources execute it as a classic script head.

Governs: `scripts/vendor-reader.mjs`

### FOLIATE_FILES pins each foliate-js file by SHA-256

In scripts/vendor-reader.mjs, FOLIATE_FILES pins the foliate-js files Reader vendors at FOLIATE_COMMIT, each by its SHA-256. epubcfi.js is imported by epub.js and the rest are self-contained. The pins make a commit that no longer serves these bytes fail loudly in download instead of vendoring different parser code.

Governs: `scripts/vendor-reader.mjs`

### PDFJS_RECENT_APIS lists only the recent APIs pdf.js calls unguarded

In scripts/vendor-reader.mjs, PDFJS_RECENT_APIS pairs each recent API pdf.js may call, as a pattern over its minified source, with the core-js modules that polyfill it. A call pdf.js guards itself, such as Float16Array behind FeatureTest, is left out. A false match costs only a polyfill core-js skips at runtime, while a missing row risks a missing polyfill on READER_ENGINE_FLOOR, so a pdf.js update reviews this table against its release notes.

Governs: `scripts/vendor-reader.mjs`

### PDFJS_TARBALL_SHA256 pins the pdfjs-dist tarball so a changed package fails loudly

In scripts/vendor-reader.mjs, PDFJS_TARBALL_SHA256 pins the npm pack pdfjs-dist tarball for PDFJS_VERSION. packPdfjs verifies the downloaded tarball against this hash before extracting it, so a changed package fails loudly instead of being vendored. Dropping the pin lets altered bytes enter the committed vendor output unchecked.

Governs: `scripts/vendor-reader.mjs`

### vendor-reader.mjs vendors Reader libraries as source text the Frame evaluates when a Document opens

In scripts/vendor-reader.mjs, the script vendors pdf.js and the foliate-js parser modules, plus a self-contained parser bundle and the core-js polyfills pdf.js needs on READER_ENGINE_FLOOR, into plugins/maibuk-reader/vendor/. The Frame content security policy forbids Workers and relative module imports, as docs/plugins/frame-ui.md states, so every library ships as source text the Plugin carries as raw strings and evaluates only when a Document opens. The output is committed, so a second run leaves the working tree unchanged, and plugins/maibuk-reader/vendor/README.md records provenance and licences.

Governs: `scripts/vendor-reader.mjs`

### Both dev lanes share a narrowed watcher and startup warmup, and Vitest disables both

vite.config.ts sets devServer from devWatchIgnored in scripts/dev-server.mjs, with warmup clientFiles set to ./src/main.tsx. Warming the static module graph while Tauri compiles Rust or before a browser tab opens drops the first page load from about 5.5s to 2.7s. Vitest reuses the config and its watch mode needs the same watcher to keep seeing plugins/ and templates/ tests, so neither setting applies under Vitest.

Governs: `vite.config.ts`

### Built-in Plugin dev serving confines requested paths to dist/plugins

In vite.config.ts, builtInPluginsDevServe rejects any normalized /plugins/ path whose resolved file leaves dist/plugins/. The dev server serves the project root, so without this confinement a traversal request resolves outside the build output. Such paths fall through to the next middleware instead of being served.

Governs: `vite.config.ts`

### Built-in Plugin dev serving is registered in configureServer before Vite internal middleware and the SPA fallback

In vite.config.ts, builtInPluginsDevServe registers its middleware during configureServer. That ordering runs the handler before Vite internal middlewares and the SPA fallback, so /plugins/ requests reach dist/plugins/ during development. Registering it later lets the fallback answer those requests with index.html and the app loads no Built-in Plugins.

Governs: `vite.config.ts`

### CHANGELOG files are full-run triggers because Vitest does not trace their imports to tests

vite.config.ts includes **/CHANGELOG*.md in test forceRerunTriggers. The bundled Release Notes import changelog files through ?raw and import.meta.glob, which vitest --changed does not trace to their tests. Omitting the pattern lets a changelog change skip the Release Notes tests.

Governs: `vite.config.ts`

### Conformance coverage excludes the native-only seam and page modules

The coverage include list in vite.config.ts deliberately excludes src/features/plugins/conformance/seam.ts and ConformancePage.tsx, plus fixture.ts, run.ts, and index.ts on the same path. The real seam (sandbox, Worker, broker, and lifecycle) runs only in the native lane: run.test.ts reaches run.ts with the seam, reporter, and checks mocked, and route-gate.test.ts matches ConformancePage only as routed text, so no Vitest test executes the native-only modules. Including them would count code Vitest cannot reach against the thresholds.

Governs: `vite.config.ts`

### Dev and preview servers send cross-origin isolation headers for threaded Dictation

vite.config.ts defines isolation with Cross-Origin-Opener-Policy same-origin and Cross-Origin-Embedder-Policy credentialless for threaded Dictation on SharedArrayBuffer. The values match public/_headers in production, and the preview block reuses isolation because the E2E suite runs against vite preview. Removing them removes cross-origin isolation and threaded Dictation loses SharedArrayBuffer.

Governs: `vite.config.ts`

### forceRerunTriggers runs the full suite for config and dependency changes and mirrors CI FULL_RUN

vite.config.ts sets test forceRerunTriggers, and a change to any listed path makes vitest --changed and vitest related run every test. The array replaces the Vitest defaults, so it lists package.json and vite.config.ts itself. The same list stays in sync with FULL_RUN in the changes job of .github/workflows/ci.yml (issue #853), because drift makes local changed runs and CI select different suites.

Governs: `vite.config.ts`

### Frame bundle setup runs before Frame tests read Plugin Frame entries

vite.config.ts sets test globalSetup to ./src/test/support/frame-bundle-setup.ts. That setup builds each Plugin Frame entry into the source tree before Frame tests read it from the manifest bundle path. Without it, Frame tests read a missing or stale bundle.

Governs: `vite.config.ts`

### Maps coverage includes only the pure DOM-free export core

vite.config.ts includes plugins/maibuk-maps/export.ts in test coverage include for the Maps Built-in Plugin (issue #753). The export core is pure and DOM-free, so its tests need no canvas. Including DOM or canvas dependent Maps files would put code outside that test setup into the measured list.

Governs: `vite.config.ts`

### Plugin tooling coverage excludes steps.ts, whose heavy steps run only in the slow lane

The coverage include list in vite.config.ts lists the Plugin tooling CLI, config, file listing, and boundary, layout, and package checks, but deliberately not scripts/plugin/steps.ts. builtin-checks.test.ts imports only boundaryStep and lintStep from steps.ts in the normal unit suite, while the steps that drive Vite builds, typechecks, test runs, and packaging run only in the slow lane. Including steps.ts would count that mostly unexercised orchestration against the coverage thresholds.

Governs: `vite.config.ts`

### Plugins bench coverage excludes the WebKitGTK driver files

vite.config.ts includes src/lib/bench-marks.ts and the bench measure and types files in test coverage include for the Plugins bench lane (issue #448). driver.ts, seed.ts, protocol.ts, and index.ts are deliberately absent because the gated WebKitGTK driver runs only inside the real app and no Vitest test reaches them. Including them measures code the unit suite never runs.

Governs: `vite.config.ts`

### Startup first frame files are in coverage while the inlined boot script is not instrumented

vite.config.ts includes src/features/theme/boot-theme.ts, src/features/theme/window-background.ts, and src/lib/startup-screen.ts in test coverage include for the startup first frame (#624). The files supply the snapshot the inline boot script reads, the window background report, and the capture LoadingScreen continues. src/features/theme/boot-theme-script.js is a classic script read as text and inlined, so it is never imported and cannot be instrumented, and its own test runs the script.

Governs: `vite.config.ts`

### Tauri development keeps Vite screen clearing off

In vite.config.ts, the desktop development branch sets clearScreen false. Vite clearing the screen would obscure Rust errors in the Tauri development terminal, so that branch keeps them visible.

Governs: `vite.config.ts`

### Tauri development uses a fixed port and fails when it is unavailable

vite.config.ts sets server port 1420 and strictPort true in the Tauri branch of the exported config, matching devUrl in src-tauri/tauri.conf.json. Tauri expects this fixed port, so strictPort fails instead of letting Vite move to another port. Moving silently leaves Tauri pointing at a port nothing serves.

Governs: `vite.config.ts`

### The app base is absolute so nested route reloads resolve assets from the root

vite.config.ts sets base to / in the exported config. With a relative base, reloading a nested route such as /book/:id resolves assets under /book/ and the SPA fallback answers module requests with index.html. An absolute base keeps asset URLs at the root on those reloads.

Governs: `vite.config.ts`

### The Vite dev server serves Built-in Plugin files from dist/plugins at /plugins/

vite.config.ts defines builtInPluginsDevServe, a Vite plugin that serves dist/plugins/ at /plugins/ during development. The app fetches plugins/index.json and shipped Plugin files relative to its base, while a Release build serves them from dist/ and the dev server serves the project root. Without this plugin the fetch hits the SPA fallback and dev loads no Built-in Plugins. Both dev lanes build the Plugins before Vite starts, so the folder is current at dev start and not on each HMR change.

Governs: `vite.config.ts`

### Vite pre-bundles Worker startup imports at server start

vite.config.ts sets optimizeDeps entries and exclude from DEP_SCAN_ENTRIES and DEP_EXCLUDE in scripts/dev-server.mjs. Pre-bundling what Workers import at startup prevents Vite from finding a missing package mid-session, re-bundling, and reloading the page. Scanning only index.html misses Worker-only imports because the dependency scan does not follow Worker entries.

Governs: `vite.config.ts`

### Vitest disables Node experimental web storage so jsdom localStorage stays visible

vite.config.ts sets test execArgv to --no-experimental-webstorage. Node 26 defines its own localStorage global as undefined without a storage file, and that global hides the jsdom localStorage. Disabling experimental web storage keeps the dom project tests on the jsdom implementation.

Governs: `vite.config.ts`

### Vitest projects split tests by file extension and set include per project

vite.config.ts defines the dom and node projects under test projects, with .test.tsx files in jsdom and .test.ts files in Node. A .test.ts file that needs the DOM opts in with a // @vitest-environment jsdom docblock, per CODING_STANDARDS.md Testing. Each project sets its own include because extends concatenates a root include instead of replacing it.

Governs: `vite.config.ts`

### waitForIdleWork awaits the Plugin launch marker, not a fixed settle

waitForIdleWork in e2e/support/idle.ts polls `window.__maibukPluginLaunchSeam.completed` instead of queueing one requestIdleCallback and sleeping 50 ms. The fixed sleep can expire before earlier callbacks start on a slow machine, and then an assertion passes vacuously. src/features/plugins/launch-seam.ts installs the marker only under ENDPOINT_SEAM_ENABLED in src/main.tsx, so shipped builds carry none. It completes in a finally around the deferred launch Plugin load, errors included. The wait therefore ends on every engine, whether or not any Plugin is installed. A marker that never lands fails the helper after a bounded timeout instead of passing silently.

Governs: `e2e/support/idle.ts`, `src/features/plugins/launch-seam.ts`, `src/main.tsx`

### buildWeb in e2e/run-steps.mjs compiles the E2E only Plugin Endpoint seam in only for E2E builds

buildWeb in e2e/run-steps.mjs sets VITE_E2E_ENDPOINT_SEAM=1 for the E2E web build. The E2E only Plugin Endpoint seam in src/features/plugins/endpoint-seam.ts and the Plugin launch seam in src/features/plugins/launch-seam.ts, gated by ENDPOINT_SEAM_ENABLED in src/main.tsx, compile in only there, and every other build drops them. Gating the seams on the Built-in seed flag tied unrelated test seams together and hid which build actually installs the Endpoint seam.

Governs: `e2e/run-steps.mjs`, `src/main.tsx`

### Merge only the newest attempt of each test shard report

In `.github/workflows/ci.yml`, each `tests` job uploads its Vitest blob report under a name containing `github.run_attempt`, and the `coverage` job merges only the newest attempt of each shard. A re-run uploads a second report under the same base name, and download-artifact keeps the report with the higher ID, which can be the old failed attempt. Sharing one name across attempts can therefore merge a stale failed report instead of the re-run.

Governs: `.github/workflows/ci.yml`

### Report the time budget from the merged run even when a shard failed

In `.github/workflows/ci.yml`, the `coverage` job runs the merge with the time budget reporter configured in `vite.config.ts` and does not pass a `--reporter` flag. A `--reporter` flag would replace the configured reporter, and a merge that runs only on success would lose the time budget whenever a shard failed. The merge therefore runs after a failed shard too, unless the run was cancelled or the full run was not requested.

Governs: `.github/workflows/ci.yml`

### Typecheck in the fast CI job apart from the test shards

In `.github/workflows/ci.yml`, the `typecheck` job runs `pnpm typecheck` from `package.json`, which runs `tsc` over the root project and `tsc -p tsconfig.node.json --noEmit` for `vite.config.ts`. Vitest strips types without checking them, and plain `tsc` skips referenced projects, so a typecheck that runs only late in a test job or only on the root project lets test-file and Vite config type errors reach main. The `typecheck` job therefore needs only the gate job and runs the full typecheck apart from the test shards.

Governs: `.github/workflows/ci.yml`

### The Windows cross-build installs the NSIS header Ubuntu lacks

The `build-windows` job in `.github/workflows/release.yml` installs `Win/RestartManager.nsh` from the NSIS 3.13 zip before the tauri-action step, and `src/test/unit/update-release-config.test.ts` holds it there. Ubuntu nsis 3.08 does not ship `Win/RestartManager.nsh`, which the Tauri 2.12 installer template includes. Removing the install step makes makensis abort the Windows cross-build on Ubuntu.

Governs: `.github/workflows/release.yml`

### clearBundleType accepts a lone bundle type marker when newer rustc inlines the comparison constants

scripts/clear-bundle-type.mjs in clearBundleType accepts either six markers or one lone value marker. Newer rustc (1.99 in CI) inlines the five comparison constants, so a release binary may carry only the value marker. Reversing this and requiring six markers makes the release step throw on current compiler output instead of resetting the bundle type to UNK.

Governs: `scripts/clear-bundle-type.mjs`

### devWatchIgnored reads the filesystem because chokidar first asks without stats

scripts/dev-server.mjs in devWatchIgnored checks the filesystem when chokidar calls the matcher without stats. Chokidar asks first without stats, so a folder created after startup otherwise reads as a file path and gets watched. Reversing the disk check makes new root folders such as coverage trigger rebuilds the dev server is meant to ignore.

Governs: `scripts/dev-server.mjs`

### pnpm lint reads the Biome JSON summary because biome check exits 0 on infos

scripts/lint.mjs in lintFindings counts errors, warnings, and infos from the Biome JSON summary instead of trusting the exit code. biome check --error-on-warnings exits 0 on infos, so an exit code check passes info findings silently. Reversing this lets lint findings survive a green gate.

Governs: `scripts/lint.mjs`

### The release notes banned-words mode does not read stdin

scripts/release-notes-check.mjs in its banned words mode prints banned words without reading stdin because release.sh calls it from a terminal whose stdin stays open with no data. Reading stdin there hung the release before any AI call. Reversing this hangs the release on an open terminal stdin.

Governs: `scripts/release-notes-check.mjs`

### Suite-wide guards run beside narrowed test runs

`scripts/test-guards.mjs` selects `guardTests` tests that read repo files through `node:fs`, e2e guards, or repo scripts, and `pnpm test:guards` runs them beside narrowed runs. Vitest relates a test to a change only through imports, so a run narrowed to touched files skips tests that read files they never import, and those guards then fail in CI on the unread change. Removing the guard lane brings back suite-wide guard failures in CI after local narrowed runs pass.

Governs: `scripts/test-guards.mjs`

### buildWeb in e2e/run-steps.mjs compiles the E2E only Built-in seed in only for E2E builds

buildWeb in e2e/run-steps.mjs sets VITE_BUILD_TARGET=web and VITE_E2E_BUILTIN_SEED=1 for the E2E web build. The E2E only Built-in seed in src/features/plugins/builtin.ts compiles in only there, and every other build drops it. Setting the seed in shared build paths ships test seed Plugins in builds that must not carry them.

Governs: `e2e/run-steps.mjs`, `src/features/plugins/builtin.ts`

### buildWeb in e2e/run-steps.mjs compiles the E2E only Update seam in only for E2E builds

buildWeb in e2e/run-steps.mjs sets VITE_E2E_UPDATE_SEAM=1 for the E2E web build. The E2E only Update seam in src/features/update/e2e-seam.ts, which exposes window.__maibukUpdateSeam for the Update specs, compiles in only there, and every other build drops it. Gating the seam on the Built-in seed flag tied two unrelated test seams together and hid which build actually installs the updater seam.

Governs: `e2e/run-steps.mjs`, `src/features/update/e2e-seam.ts`

### TinyASR WASM is a pinned upstream file, checked by sha256

`fetchTinyAsrWasm` in `scripts/fetch-dictation-runtime.mjs` downloads the relaxed SIMD and plain builds from the same library commit `src-tauri/Cargo.toml` pins, into git-ignored `vendor/tinyasr/wasm`, and rejects any other sha256. The two pins move together, or web and desktop run different recognizers. crates.io 0.1.0 predates the change to Apache-2.0, so neither pin may use it (#1553).

Governs: `scripts/fetch-dictation-runtime.mjs`, `src-tauri/Cargo.toml`

### builtInPlugins takes an Iterable, so a spec with two Built-in Plugins passes a Set

Playwright reads a two-item array whose second item is an object as `[value, options]`, so `builtInPlugins: [{ id: a }, { id: b }]` in `test.use` silently keeps only the first Built-in. The option is typed `Iterable<BuiltInPluginSeed>` in `e2e/support/test.ts`, as `plugins` is, and a spec that seeds two passes a `Set`.

Governs: `e2e/support/test.ts`, `e2e/support/storage.ts`, `e2e/specs/plugins-plugin-tools.spec.ts`

### The Plugin Tools spec opens the MCP Server page by URL

The palette warm-starts Reader (`warmStart: "intent"`), so opening the page by its Command would start Reader before the Agent's first request and the spec could not show that the call itself starts it.

Governs: `e2e/specs/plugins-plugin-tools.spec.ts`
