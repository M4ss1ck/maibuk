---
status: accepted
---

# Desktop backend decisions

Decisions in the Tauri desktop backend outside the Plugin host, the Library database, and Dictation: the main window and its background, the tray and resource usage, the Backup Directory and trusted directory gates, exact alarms, and the updater, recovered from code comments under ADR 0045. They refine ADR 0047 (platform adapters) and ADR 0010 where those already touch the same code.

## Decisions

### A typed Backup Directory must be an absolute folder path below a root

In src-tauri/src/backup.rs, validate_directory requires a typed Backup Directory to be an absolute path to a folder below a filesystem root. A relative path or a tilde path resolves against the process working directory instead of the folder the author typed, and parent traversal is rejected by the fs plugin. Accepting those paths grants a folder other than the approved typed path.

Governs: `src-tauri/src/backup.rs` symbol `validate_directory`

### The clipboard image command returns an empty response for no copied image

In src-tauri/src/clipboard_image.rs, read_clipboard_image_file returns an empty response when the clipboard holds no image file and otherwise returns MIME type, one newline, and file bytes. The webview treats empty as no copied image file and builds a blob from bytes after the first newline. Returning an error for a text-only or empty clipboard breaks the paste path for ordinary copies, and changing the response shape breaks the webview blob construction.

Governs: `src-tauri/src/clipboard_image.rs` symbol `read_clipboard_image_file`

### The copied image command takes no path argument

In src-tauri/src/clipboard_image.rs, `read_clipboard_image_file` takes no path argument and reads only the file the OS clipboard names. The fs scope forbids the webview from reading that path itself, so Rust reads the file the author copied and hands the bytes over. Accepting a path from the webview would hand it back the ability to read any file it names, which is the access the fs scope exists to deny.

Governs: `src-tauri/src/clipboard_image.rs` symbol `read_clipboard_image_file`

### Android JNI helper clears a thrown Java exception before returning

In src-tauri/src/exact_alarms.rs, with_activity clears a pending Java exception when the callback returns an error. A thrown exception left pending on the thread stays pending for the next JNI call, so later Android calls inherit the earlier failure. Returning without clearing turns one failed exact alarm call into errors on unrelated subsequent JNI work.

Governs: `src-tauri/src/exact_alarms.rs` symbol `with_activity`

### The dev desktop build carries a .dev identifier suffix

src-tauri/src/lib.rs `is_dev_identifier` treats identifiers ending in `.dev` as the dev build, and the build config gives the dev desktop build that suffix. The suffix keeps dev build keychain entries, Plugin Directory, and tray identity separate from the installed app. Removing it makes dev and installed builds share those stores and identities.

Governs: `src-tauri/src/lib.rs` symbol `is_dev_identifier`

### The dev build sets a distinct X11 window class

src-tauri/src/lib.rs `window_class_override` returns `maibuk-dev` for dev identifiers on Linux. Linux panels match windows to `.desktop` launchers by `WM_CLASS` and draw the launcher icon, so the dev window under `maibuk` would show the release icon and group with the installed app. Removing the override breaks dev window icon and grouping.

Governs: `src-tauri/src/lib.rs` symbol `window_class_override`

### WebKitGTK caches shrink to a single document viewer cache

src-tauri/src/lib.rs `tune_webkit_memory` sets WebKitGTK CacheModel DocumentViewer and disables the page cache and offline web application cache on Linux. Maibuk serves one local page, so other page caches only hold memory and the page cache never restores a page in this single page app. Restoring browser defaults wastes memory for the life of the window.

Governs: `src-tauri/src/lib.rs` symbol `tune_webkit_memory`

### The program name is set before the Tauri builder starts

src-tauri/src/lib.rs `run` calls `gtk::glib::set_prgname` with the dev window class before building the Tauri application. GTK reads the window class from the program name at startup, so setting it after startup has no effect. Moving the call later leaves the dev window grouped under the installed app identity.

Governs: `src-tauri/src/lib.rs` symbol `run`

### The main window stays hidden until its page loads

src-tauri/src/lib.rs `run` creates the main window hidden and reveals it from the page load handler, with `set_background_color` painting the last resolved theme color or stylesheet default beforehand. WebKitGTK paints a new WebView white until the page loads whatever the background color is (#624), so showing the window at creation flashes white. Showing it early or dropping the painted color brings back the white first frame.

Governs: `src-tauri/src/lib.rs` symbol `run`

### Restart relaunches with shown arguments on exit

src-tauri/src/lib.rs `on_run_event` relaunches on the Exit of a restart with `window_background::shown_args` instead of Tauri restart. Tauri restart reuses the launch arguments, so restarting an autostart launch with `--minimized` came back hidden in the tray. Plugins have handled Exit by then, so the single-instance D-Bus name is free for the new process.

Governs: `src-tauri/src/lib.rs` symbol `on_run_event`

### Release builds use the Windows subsystem without a console window

src-tauri/src/main.rs `main` compiles with the windows subsystem in release through `windows_subsystem`. The attribute prevents an additional console window beside the app window on Windows in release builds. Removing it brings the console window back for installed release builds.

Governs: `src-tauri/src/main.rs` symbol `main`

### Default tray Labels to English before the frontend reports its language

In src-tauri/src/resource_usage/format.rs, the Default impl for Labels provides the English tray wording. The tray is built before the frontend reports its language, so this default covers the tray shown at startup. Removing it leaves the first tray without labels until configure_tray arrives.

Governs: `src-tauri/src/resource_usage/format.rs` symbol `Labels`

### Configure tray sampling from the frontend and update tray lines in place

In src-tauri/src/resource_usage/mod.rs, Resource Usage settings live in the frontend store, so Rust cannot read the toggle at boot and the frontend calls configure_tray at startup and whenever language, toggle, or Backup Directory changes. While on, separate threads sample CPU and RAM every 2 s and walk storage every 60 s or when poked, so a slow Backup Directory never delays the CPU line. Tray lines update in place through set_text and the menu is never rebuilt on open, because tray-icon emits no open event on Linux and a Win32 popup does not reliably repaint text changed while open.

Governs: `src-tauri/src/resource_usage/mod.rs` symbol `configure_tray`

### Send numeric Resource Usage values to Settings, not tray wording

In src-tauri/src/resource_usage/mod.rs, Summary carries raw shares and byte counts: cpu share, ram bytes and share, and storage total with App, Data, Backups, and Plugins sizes. Settings formats them in the author's locale to draw bars, while the tray keeps formatting its own lines from Labels. Preformatted strings would make the panel parse display text to size bars. Keep the Summary fields in sync with ResourceUsageSummary in src/lib/platform/types.ts.

Governs: `src-tauri/src/resource_usage/mod.rs` symbol `Summary`

### Take the first CPU sample pair 500 ms apart in FIRST_PROCESS_INTERVAL

In src-tauri/src/resource_usage/mod.rs, FIRST_PROCESS_INTERVAL spaces the first two CPU samples 500 ms apart because computing a share needs two samples. That fills the CPU line well inside a second of the toggle turning on. Using the normal 2 s interval first would leave the CPU line blank for that longer span.

Governs: `src-tauri/src/resource_usage/mod.rs` symbol `FIRST_PROCESS_INTERVAL`

### Keep Values total unknown until a whole storage walk ends

In src-tauri/src/resource_usage/mod.rs, Values total stays None until a whole storage walk has ended. The first walk therefore never shows a partial sum as the storage total. Summing whichever lines have reported so far would present an understated total as final.

Governs: `src-tauri/src/resource_usage/mod.rs` symbol `Values`

### Drop samples from a stopped run through the Values run generation

In src-tauri/src/resource_usage/mod.rs, Values run identifies which sampling run produced a sample, and publish drops a sample under the values lock when its run has since been stopped. A late sample from an older run can therefore never land in a later run. Removing the generation check lets stale CPU, RAM, or storage values overwrite a restarted run.

Governs: `src-tauri/src/resource_usage/mod.rs` symbol `Values`

### Hold the configuring lock for a whole configure call in Shared

In src-tauri/src/resource_usage/mod.rs, Shared configuring is held for a whole configure call. Two configure calls therefore never interleave and leave a menu showing whose items no sample updates. Dropping the lock lets one call replace the tray lines while another finishes against the old lines.

Governs: `src-tauri/src/resource_usage/mod.rs` symbol `Shared`

### Keep ResourceUsage concrete over the Wry runtime

In src-tauri/src/resource_usage/mod.rs, ResourceUsage is managed state that is not generic over the runtime. Commands that are generic over their runtime can therefore still name ResourceUsage and poke a storage walk through try_state. Making the state generic would stop those generic commands from reaching the storage refresh.

Governs: `src-tauri/src/resource_usage/mod.rs` symbol `ResourceUsage`

### Show the latest values on newly built tray lines in menu

In src-tauri/src/resource_usage/mod.rs, menu stores the newly built Lines and then shows the latest values on them. A sample that landed while the items were built went to the old items or nowhere, so the new items would otherwise show stale text until the next sample. Removing the show call leaves a rebuilt menu displaying old usage lines.

Governs: `src-tauri/src/resource_usage/mod.rs` symbol `menu`

### Hold no lock across set_text calls in show

In src-tauri/src/resource_usage/mod.rs, show clones the Lines under the lines lock and releases it before calling set_text. set_text waits on the main thread, so holding the lock across it would stall any code that needs the lock until the main thread answers. The clone keeps the menu items usable without keeping the lock.

Governs: `src-tauri/src/resource_usage/mod.rs` symbol `show`

### Count only the install roots each packaging format installs in install_roots_of

In src-tauri/src/resource_usage/mod.rs, install_roots_of counts the AppImage file alone for an AppImage install. Otherwise it counts the executable and resource folder, plus lib/maibuk on Linux from bundle.linux in tauri.conf.json as loaded by moonshine_ffi, while NSIS keeps everything in the resource folder. A dev build resource folder is target/debug, the whole Cargo build output, so there only the copied bundle.resources under plugins count.

Governs: `src-tauri/src/resource_usage/mod.rs` symbol `install_roots_of`

### Measure only the default or approved Backup Directory in trusted_backup_directory

In src-tauri/src/resource_usage/mod.rs, trusted_backup_directory and accepted_backup_directory accept only the default Backup Directory or the folder approved through native UI. Any other folder the frontend sends is dropped, so a script cannot make Rust walk and size an arbitrary folder. Accepting the sent path as given lets any folder be measured and opened from the tray without approval.

Governs: `src-tauri/src/resource_usage/mod.rs` symbol `trusted_backup_directory`

### Run configure_tray async off the main thread

In src-tauri/src/resource_usage/mod.rs, configure_tray is async so it runs off the main thread. Building tray menu items waits on the main thread, so a synchronous command would block it during menu construction. Keeping the async form preserves the threading Tauri gives async commands.

Governs: `src-tauri/src/resource_usage/mod.rs` symbol `configure_tray`

### Measure the process tree by parent PID with PSS or private working set

In src-tauri/src/resource_usage/process.rs, the tree is found through parent PIDs and never process names, so it covers the WebKitGTK web and network processes and the WebView2 tree without picking up another app processes that share a name. Memory is PSS on Linux from summed smaps_rollup and the private working set on Windows as Task Manager shows, never RSS, because RSS counts every shared library once per process and would overstate a multi-process tree. A process that cannot be read is left out rather than estimated.

Governs: `src-tauri/src/resource_usage/process.rs` symbol `sample`

### Distinguish a reused PID by start time in ProcessSample started

In src-tauri/src/resource_usage/process.rs, ProcessSample started distinguishes a reused PID from the process that had it before. Keying CPU times by PID alone would subtract the dead process time from the new process and corrupt its share. The start time keeps the two processes apart.

Governs: `src-tauri/src/resource_usage/process.rs` symbol `ProcessSample`

### Keep ProcessSample cpu_time in the same unit as Sample machine_time

In src-tauri/src/resource_usage/process.rs, ProcessSample cpu_time uses the same unit as Sample machine_time. CpuMeter share divides elapsed process time by elapsed machine time, so the units must match for the ratio to mean anything. Converting only one side scales the reported CPU share by the wrong factor.

Governs: `src-tauri/src/resource_usage/process.rs` symbol `ProcessSample`

### Count a newly appeared process across the whole interval in CpuMeter share

In src-tauri/src/resource_usage/process.rs, CpuMeter share returns None for the first sample and otherwise the tree share 0.0 to 1.0 since the previous sample. A process that appeared since then counts all its time because it started inside the interval, while one that exited takes its time with it. Treating a new process as a zero baseline would understate CPU use right after a renderer starts.

Governs: `src-tauri/src/resource_usage/process.rs` symbol `CpuMeter`

### Compare Linux CPU times in USER_HZ ticks without conversion in the linux module

In src-tauri/src/resource_usage/process.rs, the linux module notes that process CPU times and /proc/stat are both in USER_HZ ticks. Their ratio therefore needs no conversion. Converting one side and not the other would scale the Linux CPU share by the tick rate.

Governs: `src-tauri/src/resource_usage/process.rs` symbol `linux::sample`

### Count /proc stat fields from the last closing parenthesis in parse_stat

In src-tauri/src/resource_usage/process.rs, parse_stat reads /proc/<pid>/stat after the command name in parentheses. That name may hold spaces or a closing parenthesis, so fields are counted from the last closing parenthesis. Splitting at the first parenthesis misreads parent, CPU time, and start time for such processes.

Governs: `src-tauri/src/resource_usage/process.rs` symbol `parse_stat`

### Use the /proc stat field numbers after the command name in parse_stat

In src-tauri/src/resource_usage/process.rs, parse_stat maps fields after the command name as state 3, ppid 4, utime 14, stime 15, and starttime 22. Those positions are the /proc/<pid>/stat layout the field helper relies on. Shifting any index reads the wrong parent, CPU time, or start time.

Governs: `src-tauri/src/resource_usage/process.rs` symbol `parse_stat`

### Sum only the first eight /proc/stat cpu columns in parse_machine_time

In src-tauri/src/resource_usage/process.rs, parse_machine_time sums the first eight columns of the cpu line of /proc/stat. Guest time is already inside user and nice, so summing the guest columns too would double count them. Double counting inflates machine time and understates the tree share.

Governs: `src-tauri/src/resource_usage/process.rs` symbol `parse_machine_time`

### Read SYSTEM_PROCESS_INFORMATION fields at their offsets in the windows module

In src-tauri/src/resource_usage/process.rs, the windows module reads the SystemProcessInformation table returned by NtQuerySystemInformation. The 64-bit SYSTEM_PROCESS_INFORMATION layout is unchanged since Windows Vista and windows-sys hides these fields in Reserved1, so they are read at their offsets. Using the binding fields instead yields no parent, CPU time, or private working set values.

Governs: `src-tauri/src/resource_usage/process.rs` symbol `windows::sample`

### Keep windows Record cpu_time in 100 ns units like GetSystemTimes

In src-tauri/src/resource_usage/process.rs, windows Record cpu_time is kernel plus user time in 100 ns units like GetSystemTimes. That matches the unit of the machine time built from GetSystemTimes in sample. Mixing units would corrupt the CPU share ratio on Windows.

Governs: `src-tauri/src/resource_usage/process.rs` symbol `windows::Record`

### Stop the windows record walk at a malformed record in parse

In src-tauri/src/resource_usage/process.rs, windows parse walks the linked records and stops at a malformed one. It never reads past the buffer when a record is shorter than MIN_RECORD. Continuing on a truncated record would read garbage fields or index outside the record slice.

Governs: `src-tauri/src/resource_usage/process.rs` symbol `windows::parse`

### Retry NtQuerySystemInformation with a growing u64 buffer in the windows sample

In src-tauri/src/resource_usage/process.rs, the windows sample retries NtQuerySystemInformation when the returned status reports the table grew between the size query and the read. The buffer grows with headroom and u64 storage keeps the records 8-byte aligned for the offset reads. A single fixed size buffer would lose the sample whenever the process table grew during the call.

Governs: `src-tauri/src/resource_usage/process.rs` symbol `windows::sample`

### Reject a windows child that starts before its parent in sample

In src-tauri/src/resource_usage/process.rs, the windows sample drops a descendant whose record start time precedes its parent start time. A child whose parent exited and whose PID was reused by an unrelated process still names the old parent, while a real child never starts before its parent. Without the guard another app reused process is counted as Maibuk usage.

Governs: `src-tauri/src/resource_usage/process.rs` symbol `sample`

### Sum kernel and user GetSystemTimes as machine time in the windows sample

In src-tauri/src/resource_usage/process.rs, the windows sample sets machine_time to kernel plus user from GetSystemTimes. Kernel time already includes idle time, so adding idle would count it twice. Double counting idle understates the tree share of the machine.

Governs: `src-tauri/src/resource_usage/process.rs` symbol `windows::sample`

### Count each storage byte once across Resource Usage lines in storage.rs

In src-tauri/src/resource_usage/storage.rs, every byte is counted once: a root nested inside another line root is left out of the outer walk and counted on its own line, a root repeated or nested within the same line is walked once, and a file with several hard links counts once as du does. Sizes are apparent sizes of files and symlinks with a folder entry counting 0, as in GNU du -sb in coreutils 9 which the lines are checked against. Counting nested or hard linked bytes again inflates the line totals.

Governs: `src-tauri/src/resource_usage/storage.rs` symbol `walk`

### Report each storage line as its walk ends in measure_each

In src-tauri/src/resource_usage/storage.rs, measure_each reports each line size in order as soon as its roots are walked. A slow line therefore never holds back the lines before it. Collecting every size before reporting any would delay fast lines behind the slowest walk, such as a large Backup Directory.

Governs: `src-tauri/src/resource_usage/storage.rs` symbol `measure_each`

### Assign a shared storage root to the later line in assign_roots

In src-tauri/src/resource_usage/storage.rs, assign_roots gives a root named by two lines to the later line. That narrower name wins, so a Backup Directory set to a Data folder is the Backups line and Data goes without it, as with a nested root. A root inside another root of the same line is already counted by that walk. First line ownership would mislabel the narrower line total.

Governs: `src-tauri/src/resource_usage/storage.rs` symbol `assign_roots`

### Canonicalize storage roots before comparing nesting in assign_roots

In src-tauri/src/resource_usage/storage.rs, assign_roots canonicalizes each root before comparing it with the roots already owned. Real locations are compared so a root reached through a symlink still nests where it really lives, and a missing root keeps its own path. Comparing lexical paths would miss the nesting and count the same bytes on two lines.

Governs: `src-tauri/src/resource_usage/storage.rs` symbol `assign_roots`

### Follow only the storage root symlink in walk

In src-tauri/src/resource_usage/storage.rs, walk reads the root with fs::metadata so the root itself is followed if it is a symlink, and reads everything below it with symlink_metadata so nothing below it is followed. Using symlink_metadata for the root would count the link instead of the folder it names. Following links below the root would count files outside the line.

Governs: `src-tauri/src/resource_usage/storage.rs` symbol `walk`

### Build the tray from the last configure_tray labels in setup_tray

In src-tauri/src/tray.rs, setup_tray builds the tray with the labels and Resource Usage the frontend last sent through configure_tray. Before that first call it uses English with no usage lines, matching the Labels default. Building before any configure call without that fallback would leave the startup tray unlabeled.

Governs: `src-tauri/src/tray.rs` symbol `setup_tray`

### Persist window state before tray Quit exits in tray.rs

In src-tauri/src/tray.rs, the Quit menu handler calls save_window_state with all flags except VISIBLE before app.exit(0). Quit bypasses the window close event that the window state plugin saves on, so the latest window state must be persisted explicitly first. Removing the call loses the window position and size whenever the author quits from the tray.

Governs: `src-tauri/src/tray.rs` symbol `setup_tray`

### Ignore tray icon swap failures in set_tray_syncing

In src-tauri/src/tray.rs, set_tray_syncing swaps the tray icon while a sync is running and discards the set_icon result. Errors are ignored because a failed icon swap must never break sync. Propagating the error would turn a cosmetic tray failure into a sync failure.

Governs: `src-tauri/src/tray.rs` symbol `set_tray_syncing`

### Defer Linux tray creation until StatusNotifierWatcher owns its name

In src-tauri/src/tray_host.rs, `when_ready` builds the tray only after `org.kde.StatusNotifierWatcher` owns its bus name, or after `FALLBACK_AFTER` elapses. libayatana-appindicator 0.5.93 arms a 100ms timer that creates a legacy XEmbed GtkStatusIcon when it sees no watcher owner, and the timer is not cancelled if SNI registration then succeeds inside that window. Building at startup shows two icons for one process at login, while the deferred build avoids the duplicate and still builds for XEmbed-only desktops after the fallback.

Governs: `src-tauri/src/tray_host.rs` symbol `when_ready`

### Call Linux `when_ready` from Tauri setup on the main thread

In src-tauri/src/tray_host.rs, `when_ready` must be called from the main thread in Tauri's `setup` hook. On Linux the build runs later on the GTK main loop through the thread-local pending gate, and elsewhere it runs immediately. Calling it from another thread breaks the gate handoff through the thread-local slot on the dispatching thread.

Governs: `src-tauri/src/tray_host.rs` symbol `when_ready`

### Reach the tray gate through a thread-local slot for gio callbacks

In src-tauri/src/tray_host.rs, the watcher callback in `when_ready` captures nothing and reaches the `Gate` through the main-thread-local `PENDING` slot. gio requires Send and Sync callbacks even though it dispatches them on this thread's main context. Capturing the Rc gate directly does not satisfy those bounds.

Governs: `src-tauri/src/tray_host.rs` symbol `when_ready`

### Require approved directories to be absolute paths below a root

In src-tauri/src/trusted.rs, `validate_directory` accepts only an absolute folder path below a filesystem root and rejects ParentDir components. Relative paths and `~` would resolve against the process working directory, and `..` is rejected by the fs plugin. Relaxing the check lets an approval or fs scope entry point at a working-directory-relative location instead of the approved folder.

Governs: `src-tauri/src/trusted.rs` symbol `validate_directory`

### Grant both the given and canonical paths for approved folders

In src-tauri/src/trusted.rs, `scope_paths` returns the path as given plus its canonical real path, resolving a not-yet-existing folder through its parent. The fs scope stores patterns as given but canonicalizes the paths it checks, so a folder reached through a symlink needs both forms. Returning only one form lets the scope miss the folder reached through the other form.

Governs: `src-tauri/src/trusted.rs` symbol `scope_paths`

### Forbid directories at setup before the webview loads

In src-tauri/src/trusted.rs, `forbid_directory` recursively denies a directory to the webview even if a grant would cover it. It runs at setup, before the webview loads, because the fs scope is the webview write boundary. Running it later leaves a window where the webview can reach the directory before the denial applies.

Governs: `src-tauri/src/trusted.rs` symbol `forbid_directory`

### Allow plain HTTP only for the debug local Update feed

In src-tauri/src/updater.rs, `apply_endpoint_override` sets `dangerousInsecureTransportProtocol` only in the `cfg(debug_assertions)` build that carries the endpoint override. A local test feed is plain HTTP, so the updater rejects it without the flag. Release builds contain no code that reads the endpoint variable, so a user environment cannot redirect an Update.

Governs: `src-tauri/src/updater.rs` symbol `apply_endpoint_override`

### Persist the desktop window background outside the webview

In src-tauri/src/window_background.rs, the frontend reports the resolved `--color-background` through `set_window_background` because Rust cannot read the webview localStorage where the theme lives. The hidden main window is shown from `setup`, but a WebView paints white until its first frame arrives. Persisting the color in app data and reading it before `show()` avoids the white first frame on desktop, while Android keeps its launch behavior.

Governs: `src-tauri/src/window_background.rs` symbol `set_window_background`

### Keep Rust window background defaults mirroring the CSS background

In src-tauri/src/window_background.rs, `LIGHT` and `DARK` mirror `--color-background` in src/index.css, the light `@theme` value #fafaf9 and the dark `.dark` value #1c1917. The first frame uses these Rust defaults before the frontend reports a color. Changing the CSS values without the Rust constants, or the reverse, reintroduces a wrong-color first frame.

Governs: `src-tauri/src/window_background.rs` symbol `LIGHT`

### Write the window background through a temp path and rename

In src-tauri/src/window_background.rs, `write_background` writes the color to a temp path first and then renames it into place. A half-written persisted file is worse than the previous complete color. Writing the file directly can replace a good color with a corrupt partial file if the write is interrupted.

Governs: `src-tauri/src/window_background.rs` symbol `write_background`

### Persist and apply the reported window background immediately

In src-tauri/src/window_background.rs, `set_window_background` records the reported background and applies the parsed color to the open main window. Persisting serves the next launch, and applying serves the current session. Omitting the immediate apply leaves the old color on the open window during a theme switch and flashes the old color.

Governs: `src-tauri/src/window_background.rs` symbol `set_window_background`

### Tolerate a missing main window when applying the background

In src-tauri/src/window_background.rs, `set_window_background` applies the color only when `get_webview_window` returns the main window. The window can be gone, closed to the tray, while a theme change still lands in the running app. Assuming the window exists fails that theme change for a tray-closed window.

Governs: `src-tauri/src/window_background.rs` symbol `set_window_background`

### Reveal the main window after a fallback when page load stalls

In src-tauri/src/window_background.rs, `REVEAL_FALLBACK` is how long the main window waits for its page before showing anyway. The wait avoids showing before the first frame, but a stalled load must still get a window. Removing the fallback can leave the main window hidden indefinitely.

Governs: `src-tauri/src/window_background.rs` symbol `REVEAL_FALLBACK`

### Strip the minimized flag from arguments used to restart shown

In src-tauri/src/window_background.rs, `shown_args` returns this launch's arguments without `MINIMIZED_ARG`. Restart now is a click in the shown window, so the author expects the window back even when the launch came from autostart. Keeping the minimized flag relaunches into the tray against that expectation.

Governs: `src-tauri/src/window_background.rs` symbol `shown_args`

### Show the main window only after page load or the reveal fallback

In src-tauri/src/window_background.rs, `reveal_main_window` shows the main window on the first call only, and never for a minimized autostart or login launch, once the page has loaded or after `REVEAL_FALLBACK`. WebKitGTK paints a new WebView white until its web process delivers a frame, whatever background color it was given (issue 624). Showing the window at creation restores the white flash on GTK.

Governs: `src-tauri/src/window_background.rs` symbol `reveal_main_window`

### Retain an early window restore request until the main window exists

In src-tauri/src/window_restore.rs, `show_main_window` resolves on the event loop through `run_on_main_thread` and retains the request in `PendingWindowRestore` when Ready has not created the main window yet. A queued task alone can run before Ready and silently lose a launcher activation. `complete_startup` replays the retained request when setup completes.

Governs: `src-tauri/src/window_restore.rs` symbol `show_main_window`

### Show and present the Linux window through GTK before focus

In src-tauri/src/window_restore.rs, the Linux branch uses GTK `show_all` and `deiconify` on the main thread before presenting. Tao queues show and unminimize but checks GTK visibility and minimized state before queuing focus, so showing must happen before presenting, including when the window is hidden. Using the generic window operations on Linux can queue focus before the window is shown.

Governs: `src-tauri/src/window_restore.rs` symbol `show_main_window`

### Use X11 server time for Linux window presentation

In src-tauri/src/window_restore.rs, the Linux branch queries X11 server time after enabling property change events, with GDK_CURRENT_TIME only as fallback. GDK_CURRENT_TIME can reuse the window's last input time, which Cinnamon rejects after another app has been used. Presenting with that stale timestamp can fail to raise or focus the restored window under Cinnamon.

Governs: `src-tauri/src/window_restore.rs` symbol `show_main_window`

### Query X11 server time only on the GTK main thread with property events enabled

In src-tauri/src/window_restore.rs, the unsafe `gdk_x11_get_server_time` call runs only for a realized X11 GDK window on the GTK main thread with property change events enabled above it. Those conditions are the safety basis for the FFI call in `show_main_window`. Moving the call to another thread, window type, or event setup breaks that safety basis.

Governs: `src-tauri/src/window_restore.rs` symbol `gdk_x11_get_server_time`

### Updater permissions stay limited to Linux and Windows capabilities

`src-tauri/capabilities/updater.json` grants updater permissions only on linux and windows, and `src/test/unit/update-release-config.test.ts` requires `src-tauri/capabilities/desktop.json`, whose platforms include macOS, to carry no updater permission. tauri-build rejects a permission whose plugin is absent on the target, and the updater plugin is not built for macOS. Adding updater to the desktop capability breaks the macOS build at tauri-build.

Governs: `src-tauri/capabilities/updater.json`
