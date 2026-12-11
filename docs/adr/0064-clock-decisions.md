---
status: accepted
---

# Clock decisions

Decisions in the Clock Built-in Plugin (plugins/maibuk-clock/), recovered from code comments under ADR 0045.

## Decisions

### The alarm schedule cap reserves one host slot each for the Timer and the Pomodoro

ALARM_SCHEDULE_CAP in plugins/maibuk-clock/alarms.ts is 18 because the host allows 20 pending scheduled System Notifications per Plugin (ADR 0042) and TIMER_NOTIFICATION_ID in timer.ts and the Pomodoro's one live phase Alert in pomodoro.ts each hold one. Raising the cap to 20 lets alarm sends take the Timer or Pomodoro slot and pushes the last scheduled sends past the host limit.

Governs: `plugins/maibuk-clock/alarms.ts`

### Alarm weekdays encode Sunday as zero and an empty list as a one-off alarm

Alarm.weekdays in plugins/maibuk-clock/alarms.ts encodes Sunday as 0 through Saturday as 6, the same numbering weekdayOf uses in plugins/maibuk-clock/time.ts. An empty list means a one-off alarm, which fire and load detect by weekdays length. Renumbering the days or encoding one-off alarms differently breaks stored alarms and nextAlarmAt matching.

Governs: `plugins/maibuk-clock/alarms.ts`

### Alarm input truncates clock fields to whole in-range values before storing

wholeInput in plugins/maibuk-clock/alarms.ts truncates and clamps hour and minute to whole in-range integers. A number field may commit a fraction, and parseAlarm rejects non-integers when stored alarms load again. Storing the fraction drops the whole alarm on the next start.

Governs: `plugins/maibuk-clock/alarms.ts`

### Alarm ids use getRandomValues because the sandboxed Plugin frame lacks randomUUID

randomAlarmId in plugins/maibuk-clock/alarms.ts builds ids from crypto.getRandomValues bytes. The sandboxed Plugin frame has no crypto.randomUUID, so calling it makes adding an alarm fail. getRandomValues remains available in that frame and supplies the id bytes.

Governs: `plugins/maibuk-clock/alarms.ts`

### A refused storage write leaves alarms usable in memory

persist in createAlarms in plugins/maibuk-clock/alarms.ts catches a client.storage.set rejection and keeps the in-memory list serving edits. Plugin storage can refuse a write while the list itself stays valid for the session. Letting the rejection escape gives changed an unhandled rejection for a write the session can continue without.

Governs: `plugins/maibuk-clock/alarms.ts`

### A repeating alarm computes its next occurrence from now after firing

fire in plugins/maibuk-clock/alarms.ts passes now, not the fired occurrence, to nextAlarmAt for a repeating alarm. A device that sleeps past several occurrences therefore rings once and lands on a future occurrence. Computing from the fired occurrence can leave nextAt in the past and refire the missed occurrences one by one.

Governs: `plugins/maibuk-clock/alarms.ts`

### The time zone watch leaves due alarms to the firing timeout

The interval in holdZoneWatch in plugins/maibuk-clock/alarms.ts returns enabled alarms whose nextAt is at or before now unchanged. The firing timeout owns due alarms and advances or switches them off in fire. Recomputing a due alarm in the zone watch moves it silently past the occurrence that is due.

Governs: `plugins/maibuk-clock/alarms.ts`

### Load keeps an alarm added while startup storage is still reading

load in plugins/maibuk-clock/alarms.ts puts alarms already in the list after the stored alarms and drops stored copies with an early alarm id. An alarm can be added while the storage.get await is pending. Replacing the list with the stored alarms alone drops that early alarm.

Governs: `plugins/maibuk-clock/alarms.ts`

### Startup recomputes future alarm occurrences from now

load in plugins/maibuk-clock/alarms.ts recomputes every enabled alarm nextAt with nextAlarmAt from now after the missed pass. The time zone may change while Maibuk is closed, and stored nextAt instants come from the old zone offset. Keeping the stored instants fires local alarms at the wrong local time until some later edit recomputes them.

Governs: `plugins/maibuk-clock/alarms.ts`

### Startup resends future alarms that desktop and web hosts forget on close

load in plugins/maibuk-clock/alarms.ts calls reschedule with an empty scheduled map, so every future alarm is sent to the host again. Desktop and web notification adapters hold scheduled alerts only while Maibuk runs and report canScheduleWhileClosed false, so a restart forgets them. Omitting the resend leaves future alarms unscheduled on desktop and web until a later change happens to reschedule.

Governs: `plugins/maibuk-clock/alarms.ts`

### An hour cycle change forces scheduled alert bodies to be resent

setHourCycle in plugins/maibuk-clock/alarms.ts clears the scheduled map before calling reschedule. Scheduled alerts already carry bodies formatted in the old hour cycle, and reschedule skips an alarm whose sent occurrence is unchanged. Keeping the map leaves the old body in the pending alert until its occurrence moves.

Governs: `plugins/maibuk-clock/alarms.ts`

### The Clock Frame uses window.maibuk.port as its only host channel and keeps host keys outside tabs and dialogs

In plugins/maibuk-clock/assets/ui/clock.js, the port constant binds window.maibuk.port as the only host channel, with onMessage receiving localized labels and whole state as raw JSON and renderAll drawing nothing until both have arrived. The Frame owns only tab keys and dialog focus trap and Escape handling, so every other key reaches host Commands through the Frame shim. The script stays a classic script mirroring plugins/maibuk-clock/frame-protocol.ts because a relative import cannot resolve in the Frame opaque origin.

Governs: `plugins/maibuk-clock/assets/ui/clock.js`

### The Frame Reset defaults mirror the Worker Pomodoro defaults in cycle.ts

In plugins/maibuk-clock/assets/ui/clock.js, DEFAULT_POMODORO_SETTINGS mirrors DEFAULT_POMODORO_SETTINGS in plugins/maibuk-clock/cycle.ts because the classic Frame script cannot import the Worker module. resetSettings fills the local copy and drawResetButton compares fields against it. If the copies drift, Reset no longer restores the defaults the Worker validates and stores.

Governs: `plugins/maibuk-clock/assets/ui/clock.js`

### The Frame Pomodoro limits mirror the Worker limits in cycle.ts

In plugins/maibuk-clock/assets/ui/clock.js, POMODORO_LIMITS mirrors POMODORO_LIMITS in plugins/maibuk-clock/cycle.ts because the classic Frame script cannot import the Worker module. SETTINGS_FIELDS and drawStatic use the local ranges for validation messages and input min and max attributes. If the copies drift, the Frame accepts or refuses values on ranges the Worker Pomodoro settings validation does not use.

Governs: `plugins/maibuk-clock/assets/ui/clock.js`

### Reset stays in the settings row layout when it is hidden

In plugins/maibuk-clock/assets/ui/clock.js, RESET_HIDDEN_CLASS applies the reset-hidden class from plugins/maibuk-clock/assets/ui/clock.html, which sets visibility hidden instead of removing the box. focusableIn excludes that class, so Reset leaves the Tab order while the row layout stays put. Replacing it with hidden or display none moves the remaining controls under the pointer when Reset appears or disappears.

Governs: `plugins/maibuk-clock/assets/ui/clock.js`

### The alarm editor presets the meridiem from the draft hour at open

openEditor in plugins/maibuk-clock/assets/ui/clock.js calls setMeridiem from draft.hour in either hour cycle before the editor draws. convertEditorHour leaves the meridiem untouched when the hour field holds no valid whole number, so a later flip to 12-hour over an empty hour keeps this preset. Without it Save would read the hour from a meridiem group with nothing checked.

Governs: `plugins/maibuk-clock/assets/ui/clock.js`

### Clock fields keep caret and step keys from host focus moves

In plugins/maibuk-clock/assets/ui/clock.js, FIELD_KEYS lists ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Home and End for onFieldKeyDown. The Frame shim forwards keys the Frame does not preventDefault to the host, where arrow and Home or End keys run focus moves and Commands. If a field does not preventDefault these keys, caret and step presses leave the field instead of editing its value.

Governs: `plugins/maibuk-clock/assets/ui/clock.js`

### The Clock Frame script mirrors the wire protocol it cannot import

In plugins/maibuk-clock/frame-protocol.ts, the Worker and Frame message shapes are the one agreed contract, and the host never parses them. The Frame script in plugins/maibuk-clock/assets/ui/clock.js is a classic script in an opaque origin, so it mirrors those shapes by hand instead of importing the module (the mirror was JSDoc typedefs until the ADR 0045 sweep deleted them). A relative import fails closed there, and unmirrored shape changes break the Frame without a compile error.

Governs: `plugins/maibuk-clock/frame-protocol.ts`

### The Frame follows the stored tab only when it changes

In plugins/maibuk-clock/frame-protocol.ts, FrameStateMessage.tab carries the tab this device last opened. The Frame in plugins/maibuk-clock/assets/ui/clock.js follows that stored tab only when it changes and until the author picks a tab there, so a Worker state already in flight before the pick cannot pull the author back. Always applying the stored tab would yank the author to the old panel on every stale state.

Governs: `plugins/maibuk-clock/frame-protocol.ts`

### Alarm intents are validated before the Alarms module can clamp them

In plugins/maibuk-clock/frame-protocol.ts, alarmInput rejects a Frame alarm intent with a missing or out of range field instead of passing it on. The Alarms module in plugins/maibuk-clock/alarms.ts clamps hour and minute through wholeInput, so a malformed field that reaches it silently becomes a different Alarm time. Validating at the port keeps a malformed intent from changing anything.

Governs: `plugins/maibuk-clock/frame-protocol.ts`

### A settings request reaches one Frame once

In plugins/maibuk-clock/frame-protocol.ts, SettingsRequest holds one open-settings request between the Command and a Frame that may not have received its labels yet. request raises the pending flag and take reads and clears it, so the request reaches one Frame once. Broadcasting or queueing it would open the settings dialog in a Frame that never asked for it, or again on a later mount.

Governs: `plugins/maibuk-clock/frame-protocol.ts`

### A pending settings signal waits for the Frame labels

In plugins/maibuk-clock/frame-protocol.ts, connectClockFrame posts a pending pomodoro.openSettings signal only after the labels message has gone out. The Frame needs its words before it opens the dialog, so posting the signal first opens a dialog in the wrong language. Client errors from the language and notification calls are swallowed there, as in plugins/maibuk-clock/runtime.tsx, so a refusal leaves the defaults and the Frame stays mounted.

Governs: `plugins/maibuk-clock/frame-protocol.ts`

### The Worker rejects Timer lengths the Duration input cannot express

In plugins/maibuk-clock/frame-protocol.ts, connectClockFrame drops a timer.setLength intent above MAX_TIMER_LENGTH_MS from plugins/maibuk-clock/time.ts, the 99:59:59 the Duration input expresses. Accepting a longer length leaves a readout that cannot show the stored length while the Timer runs past it. The bound is the expressible maximum, not a clamp.

Governs: `plugins/maibuk-clock/frame-protocol.ts`

### The Clock Frame draws its own themed scrollbars

In plugins/maibuk-clock/assets/ui/clock.html, the style block draws the Frame scrollbars through its ::-webkit-scrollbar rules from the --maibuk-* theme tokens the host writes on its html element. The app rules in src/index.css never reach the Frame because its origin is opaque, so relying on them leaves the Frame with default scrollbars. The test in plugins/maibuk-clock/frame-theme.test.ts guards this duplication.

Governs: `plugins/maibuk-clock/assets/ui/clock.html`

### The Frame paints its root scrollbar gutter with the page background

In plugins/maibuk-clock/assets/ui/clock.html, html::-webkit-scrollbar-track and html::-webkit-scrollbar-corner use var(--maibuk-color-background). A document canvas does not paint under its root scrollbar, so a transparent track shows the webview base color, which stays white in the dark theme. Dropping the paint leaves a white gutter beside the Frame page in dark mode.

Governs: `plugins/maibuk-clock/assets/ui/clock.html`

### A solid token color precedes color-mix in the Frame scrollbar thumb

In plugins/maibuk-clock/assets/ui/clock.html, ::-webkit-scrollbar-thumb declares the solid var(--maibuk-color-muted-foreground) background-color before the color-mix value. WebKitGTK scrollbar paint reads an unresolved color-mix as no color and paints no thumb, so engines that resolve the mix take it and the rest keep the solid thumb. Removing the solid declaration loses the thumb on WebKitGTK.

Governs: `plugins/maibuk-clock/assets/ui/clock.html`

### A pick made before load finishes wins over the stored hour cycle

In plugins/maibuk-clock/hour-cycle.ts, createHourCycle sets mutated when the author picks an hour cycle. load checks mutated before applying the stored value, so a slow storage read cannot take back a pick made while it was in flight. Clearing or ignoring the flag lets the stored cycle silently overwrite the author pick on screen.

Governs: `plugins/maibuk-clock/hour-cycle.ts`

### Setting the shown hour cycle still writes it to storage

In plugins/maibuk-clock/hour-cycle.ts, createHourCycle.set writes the next hour cycle to Plugin storage before the already shown check returns. Before load settles, the stored cycle may still differ from the one on screen, so skipping the write keeps the old stored cycle for the next start. The early return skips only the listener notification.

Governs: `plugins/maibuk-clock/hour-cycle.ts`

### Clock runtime strings live outside the manifest locale files

In plugins/maibuk-clock/i18n.ts, the runtime catalogs load from plugins/maibuk-clock/locales/runtime/en.json and plugins/maibuk-clock/locales/runtime/es.json, and catalogFor picks a catalog by base language. The sibling locales/<lang>.json files serve the host manifest override contract, and parsePluginLocale refuses keys that name no localizable manifest field. Putting runtime keys there fails that contract, so runtime strings stay in their own folder.

Governs: `plugins/maibuk-clock/i18n.ts`

### The Clock Worker entry imports the Remote DOM polyfill first

In plugins/maibuk-clock/index.tsx, the import of servePluginUi from @/plugin-sdk/worker-ui stays first among the SDK imports. @/plugin-sdk touches HTMLElement when it evaluates, and a Worker has no DOM until the Remote DOM polyfill runs, so importing the SDK first crashes startup with HTMLElement is not defined. The test in plugins/maibuk-clock/import-boundary.test.ts guards the order.

Governs: `plugins/maibuk-clock/index.tsx`

### Clock plugin tests restore real timers before stopping test hosts

In plugins/maibuk-clock/plugin.test.tsx the afterEach of the Clock runtime suite calls vi.useRealTimers before closing Frames and awaiting host.stop. The Plugin teardown waits on a real task, which a fake clock never runs. Restoring real timers after the stop would leave the suite hanging, so the order stays.

Governs: `plugins/maibuk-clock/plugin.test.tsx`

### Clock Alarm tests restore real timers before stopping test hosts

In plugins/maibuk-clock/plugin.test.tsx the afterEach of the Clock Alarms suite calls vi.useRealTimers before closing Frames and awaiting host.stop. The Plugin teardown waits on a real task, which a fake clock never runs. Restoring real timers after the stop would leave the suite hanging, so the order stays.

Governs: `plugins/maibuk-clock/plugin.test.tsx`

### Clock Pomodoro tests restore real timers before stopping test hosts

In plugins/maibuk-clock/pomodoro.test.ts the afterEach calls vi.useRealTimers before awaiting host.stop on every built host. The Plugin teardown waits on a real task, which a fake clock never runs. Restoring real timers after the stop would leave the suite hanging, so the order stays.

Governs: `plugins/maibuk-clock/pomodoro.test.ts`

### The Clock Pomodoro holds only the phase end timeout while a phase runs

In plugins/maibuk-clock/pomodoro.ts createPomodoro holds the Cycle in memory, persists every change under one Plugin storage key, and leaves the pure arithmetic to cycle.ts. Only the phase end setTimeout is held, and only while a phase runs, so stored state never reads running past its deadline while the Worker lives. There is no interval, because the mounted page owns its own per-second redraw.

Governs: `plugins/maibuk-clock/pomodoro.ts`

### Clock Pomodoro load leaves a passed deadline ended and reports it

The load method of ClockPomodoro in plugins/maibuk-clock/pomodoro.ts reads storage once and, when reconcileCycle finds a deadline already passed, returns the ended phase and its endedAt while leaving the state ended. The runtime uses that report for the missed end toast and the page shows the phase ended where it stood. Advancing on load would skip the ended state the author needs to see and acknowledge.

Governs: `plugins/maibuk-clock/pomodoro.ts`

### A skipped Clock Pomodoro counts toward today only if the author started it

The skip method of ClockPomodoro in plugins/maibuk-clock/pomodoro.ts counts a Pomodoro toward today only when it is running or paused, meaning the author started it. A Pomodoro never started, a break, and a Pomodoro already ended and counted during load do not count. Counting those cases would inflate the daily total.

Governs: `plugins/maibuk-clock/pomodoro.ts`

### Malformed Clock Pomodoro settings fields fall back one by one

parseSettings in plugins/maibuk-clock/pomodoro.ts gives each malformed or out of range stored field its own default while keeping the valid fields. Replacing the whole settings object when one field is bad would silently discard settings the author chose. The field by field fallback isolates the damage to the bad field.

Governs: `plugins/maibuk-clock/pomodoro.ts`

### A Clock Pomodoro change before load finishes survives that load

The mutated flag in createPomodoro in plugins/maibuk-clock/pomodoro.ts records that the page or a Command changed the Cycle. load checks it after its storage read and returns without adopting the stale stored snapshot. Without the guard a slow load would overwrite the change the author just made.

Governs: `plugins/maibuk-clock/pomodoro.ts`

### A Clock Pomodoro stays usable in memory when Plugin storage refuses a write

The persist helper in createPomodoro in plugins/maibuk-clock/pomodoro.ts catches a refused client.storage.set and keeps the in memory snapshot as the working Cycle. Every later change persists the whole snapshot again, so a transient refusal does not lose the session. Letting the refusal throw into changed would break the running Cycle for a storage fault.

Governs: `plugins/maibuk-clock/pomodoro.ts`

### An early Clock Pomodoro phase end timeout is held again until the deadline

The holdEnd helper in createPomodoro in plugins/maibuk-clock/pomodoro.ts rechecks with reconcileCycle when its timeout fires. If a late clock adjustment left the deadline ahead, the result has no ended phase and holdEnd runs again for the same endsAt, so the state stays running. Treating the early timeout as the end would advance the Cycle before its deadline.

Governs: `plugins/maibuk-clock/pomodoro.ts`

### Each Clock Pomodoro phase Alert gets its own id and is withdrawn after it fires

In createPomodoro in plugins/maibuk-clock/pomodoro.ts every scheduled phase Alert takes an id built from its phase and endsAt, and the module tracks the ids of its live Alerts. A second send under the same id replaces the ended phase's Alert (ADR 0042), which is why the end timer used to run a grace delay past the deadline. The phase and endsAt id also lets a restarted Worker re-arm the same Alert the previous process left with the OS instead of adding a second one. With unique ids the end timer fires at the deadline, and when the platform reports exact timing the ended Alert's id is cancelled on the next tick so ids do not pile up toward the 20 pending limit; an inexact platform may deliver minutes late, so its id is left alone rather than withdrawn before delivery. Pause, reset and skip cancel every tracked live id, and the host cancels the rest when the Plugin is disabled.

Governs: `plugins/maibuk-clock/pomodoro.ts`

### The Clock page id matches the page id the manifest declares

CLOCK_PAGE_ID in plugins/maibuk-clock/runtime.tsx mirrors the page id in plugins/maibuk-clock/manifest.json. navigation.openPage opens the page by this id, and the host routes the Frame to it. An id that no longer matches the manifest opens nothing.

Governs: `plugins/maibuk-clock/runtime.tsx`

### The Pomodoro Settings row id matches the row id the manifest declares

POMODORO_SETTINGS_ROW_ID in plugins/maibuk-clock/runtime.tsx mirrors the settings row id in plugins/maibuk-clock/manifest.json. The serve call registers the Clock Pomodoro Settings row under it. A mismatched id leaves the host with no row to render for the declared id.

Governs: `plugins/maibuk-clock/runtime.tsx`

### The Clock Command ids match the Command ids the manifest declares

OPEN_CLOCK, TOGGLE_TIMER, TOGGLE_POMODORO, SKIP_POMODORO, OPEN_POMODORO_SETTINGS, TOGGLE_STOPWATCH and LAP_STOPWATCH in plugins/maibuk-clock/runtime.tsx mirror the Command ids in plugins/maibuk-clock/manifest.json. runClockCommand matches the host supplied id against them and does nothing on a mismatch. Renaming one constant without the manifest silently disables that Command.

Governs: `plugins/maibuk-clock/runtime.tsx`

### Clock Commands and Frames share one Timer Cycle Stopwatch and Alarms

startClock in plugins/maibuk-clock/runtime.tsx creates the Timer, Pomodoro, Stopwatch and Alarms once and keeps them for the Plugin lifetime. Command handlers and every mounted Clock Frame act on those same instances through connectClockFrame. Creating a second set per page or Command would let the copies diverge.

Governs: `plugins/maibuk-clock/runtime.tsx`

### One Clock settings request lives for the Plugin lifetime

createSettingsRequest in startClock in plugins/maibuk-clock/runtime.tsx runs once for the Plugin lifetime. A Command run while no Frame is mounted leaves its request pending until the next Frame has received its labels, and then the request reaches that Frame once. Recreating the request per page would drop a settings request made with no Frame mounted.

Governs: `plugins/maibuk-clock/runtime.tsx`

### The Clock runtime reads the app language before reconciling missed ends

In startClock in plugins/maibuk-clock/runtime.tsx the language is read and set on the Timer, Pomodoro and Alarms before timer.load and pomodoro.load reconcile anything that ended while Maibuk was closed, with en as the fallback. The returned promise settles only after that reconciliation and its one toast. Loading first would write the missed end sentences in the default language.

Governs: `plugins/maibuk-clock/runtime.tsx`

### The Clock runtime reads the 24 hour setting before writing any Alert

In startClock in plugins/maibuk-clock/runtime.tsx hourCycle.load runs before anything writes a System Notification Alert or a missed end sentence. Both therefore use the device cycle from the first write. Writing first and reading later would send the first Alerts in the wrong 12 or 24 hour form.

Governs: `plugins/maibuk-clock/runtime.tsx`

### The Clock language subscription is made once in the runtime

In startClock in plugins/maibuk-clock/runtime.tsx the language.changed subscription is registered once for the Plugin lifetime, not per page. Switching tabs mounts pages but the Timer, Pomodoro and Alarms whose language it sets live for the whole Plugin. Subscribing per page would stack duplicate handlers.

Governs: `plugins/maibuk-clock/runtime.tsx`

### The Clock hour cycle subscription is made once in the runtime

The hourCycle subscription in startClock in plugins/maibuk-clock/runtime.tsx is registered once and rewrites the Alarm Alert bodies on every change to the per device setting stored in Plugin storage. A per page subscription would rewrite the same Alerts repeatedly and leak handlers across pages.

Governs: `plugins/maibuk-clock/runtime.tsx`

### A new Clock Frame disposes the previous Frame connection

In startClock in plugins/maibuk-clock/runtime.tsx client.onFrame disposes the previous connectClockFrame connection before wiring the new Frame. The host closes the old port before the closed message from the old Frame arrives, so that message cannot be relied on to clean up. Only one whole page Clock Frame mounts at a time, so disposing the predecessor on handover leaves exactly one live connection.

Governs: `plugins/maibuk-clock/runtime.tsx`

### The Clock runtime answers the Open Clock Command itself

runClockCommand in plugins/maibuk-clock/runtime.tsx handles OPEN_CLOCK by opening the Clock page even though that navigating Command normally makes the host navigate without a command.run reaching the Plugin. Answering it keeps the page reachable through the other path. Dropping the branch would leave that path doing nothing.

Governs: `plugins/maibuk-clock/runtime.tsx`

### The Clock Pomodoro Settings row takes its bounds from POMODORO_LIMITS

createPomodoroSettings in plugins/maibuk-clock/runtime.tsx takes its number field bounds from POMODORO_LIMITS in cycle.ts, the same limits the Clock page dialog enforces. Each change writes straight to the Cycle, which persists it under its one key, so the row survives a reload. Looser bounds in the row would store settings the dialog refuses.

Governs: `plugins/maibuk-clock/runtime.tsx`

### The Clock Stopwatch holds no timer and raises no Alert

In plugins/maibuk-clock/stopwatch.ts createStopwatch holds the elapsed state from time.ts and the Laps in memory, persisting every change under one Plugin storage key. A Stopwatch never ends on its own, so nothing is held here and no Alert is raised. There is no interval, because the mounted page owns its per-second redraw.

Governs: `plugins/maibuk-clock/stopwatch.ts`

### A Clock Stopwatch change before load finishes survives that load

The mutated flag in createStopwatch in plugins/maibuk-clock/stopwatch.ts records that the page or a Command changed the Stopwatch. load checks it after its storage read and keeps the changed state instead of adopting the stale stored one. Without the guard a slow load would overwrite a Lap, pause or start the author just made.

Governs: `plugins/maibuk-clock/stopwatch.ts`

### A Clock Stopwatch stays usable in memory when Plugin storage refuses a write

The persist helper in createStopwatch in plugins/maibuk-clock/stopwatch.ts catches a refused client.storage.set and keeps the in memory state working. Each later change persists the whole state again, so a transient refusal does not end the session. Letting the refusal throw into changed would break the running Stopwatch for a storage fault.

Governs: `plugins/maibuk-clock/stopwatch.ts`

### A Clock tab picked before load finishes survives that load

The mutated flag in createClockTab in plugins/maibuk-clock/tab.ts is set when the author picks a tab. load checks it after its storage read and does not overwrite the pick with the stored value. Without the guard a slow load would silently reopen the previously stored tab.

Governs: `plugins/maibuk-clock/tab.ts`

### Picking the already open Clock tab still rewrites the stored tab

The select method in createClockTab in plugins/maibuk-clock/tab.ts writes the pick to Plugin storage before the already open check that suppresses listener notification. Before load settles, the stored tab can still differ from the default tab on screen. Skipping the write would leave the old stored tab in place for the next restart.

Governs: `plugins/maibuk-clock/tab.ts`

### The Clock tab stays open when Plugin storage refuses a write

The select method in createClockTab in plugins/maibuk-clock/tab.ts catches a refused client.storage.set and keeps the picked tab open in memory. The next pick writes to storage again. Letting the refusal throw would break tab switching for a storage fault.

Governs: `plugins/maibuk-clock/tab.ts`

### Clock test support stays out of the runtime import graph

plugins/maibuk-clock/test-support.ts is never imported by the runtime. The Built-in build bundles only the entry and its import graph, and the import boundary test skips this file the way it skips a test file, so its node fs read of the shipped manifest never reaches the Worker. Importing it from the runtime would pull test only code into the shipped Plugin.

Governs: `plugins/maibuk-clock/test-support.ts`

### formatClockTime reads offsetMinutes as UTC minus local

formatClockTime in plugins/maibuk-clock/time.ts takes offsetMinutes with the getTimezoneOffset sign, UTC minus local, so UTC+2 passes -120. The hand-rolled arithmetic has no Intl to supply a zone. Flipping the sign shifts every rendered time by twice the zone offset.

Governs: `plugins/maibuk-clock/time.ts`

### OffsetAt mirrors Date getTimezoneOffset

OffsetAt in plugins/maibuk-clock/time.ts returns an offset with the getTimezoneOffset sign, UTC minus local, at a given epoch instant. Callers supply it so the pure arithmetic reads no device clock and no Intl. Supplying the offset with the opposite sign puts Alarm occurrences hours away from the wall time they name.

Governs: `plugins/maibuk-clock/time.ts`

### AlarmTime encodes weekdays as 0=Sunday through 6 and an empty list as one-off

AlarmTime in plugins/maibuk-clock/time.ts stores weekdays as numbers 0=Sunday through 6, and an empty list means a one-off Alarm that may fire any day. The encoding is the stored and tested contract for nextAlarmAt. Renumbering the weekdays or treating empty as never silently moves or drops Alarms.

Governs: `plugins/maibuk-clock/time.ts`

### ALARM_SEARCH_DAYS walks nine local days from today

ALARM_SEARCH_DAYS in plugins/maibuk-clock/time.ts is 9 because a weekly repeat lands within the next seven days even when today time has passed. The search in nextAlarmAt therefore always finds a weekly occurrence. Shortening the walk below eight days can leave a weekly Alarm with no occurrence in the window.

Governs: `plugins/maibuk-clock/time.ts`

### PROBE_STEPS probes a full day either side of a wall time

PROBE_STEPS in plugins/maibuk-clock/time.ts probes four steps of PROBE_STEP_MS either side of a wall time in occurrenceOn. The probes span a day either side, so every offset in force near that wall time is seen. Fewer probes miss the offset on one side of a DST jump and return the wrong instant or none.

Governs: `plugins/maibuk-clock/time.ts`

### EPOCH_WEEKDAY anchors weekday arithmetic on Thursday 1970-01-01

EPOCH_WEEKDAY in plugins/maibuk-clock/time.ts is 4 because epoch day zero, 1970-01-01, is a Thursday. weekdayOf adds it modulo seven to convert epoch days to 0=Sunday numbering. Changing it shifts every computed weekday and fires weekly Alarms on the wrong day.

Governs: `plugins/maibuk-clock/time.ts`

### occurrenceOn fires once at the earlier repeated instant and at the spring-forward jump

occurrenceOn in plugins/maibuk-clock/time.ts returns the earlier instant when a fall-back reads a wall time twice, and the jump instant when a spring-forward skips it. The policy gives an Alarm in a skipped hour one firing at the gap end instead of none. Returning the later repeated instant or null for a skipped time fires late or never.

Governs: `plugins/maibuk-clock/time.ts`

### createTimer guards storage load behind the mutated flag

The mutated flag in createTimer in plugins/maibuk-clock/timer.ts records that the page or a Command changed the Timer before load finished. load returns without replacing the snapshot when the flag is set. Removing the guard lets a slow storage read overwrite a change the author already made.

Governs: `plugins/maibuk-clock/timer.ts`

### A refused Timer storage write leaves the Timer usable in memory

persist in createTimer in plugins/maibuk-clock/timer.ts swallows a refused storage.set and keeps the in-memory snapshot authoritative. changed() notifies regardless, and the next change retries the write with the current snapshot, so a store refusal degrades to lost persistence instead of a broken Timer. Surfacing the refusal would stop the Timer for a storage problem it can outlive.

Governs: `plugins/maibuk-clock/timer.ts`

### holdEnd re-arms the end timeout when it fires early

holdEnd in plugins/maibuk-clock/timer.ts re-holds the timeout when reconcileTimer reports no end because a clock adjustment left the deadline ahead. The state stays running until the deadline is really reached. Ending on the early firing marks the Timer ended before its length has run.

Governs: `plugins/maibuk-clock/timer.ts`

### The Clock Timer's drawn time stays empty while the Timer is idle or ended

In plugins/maibuk-clock/assets/ui/clock.js, drawTimerTime returns before it writes #timer-time for an idle or ended Timer, so the idle dial stays empty and the length lives in the Hours, Minutes, and Seconds fields. timerTime and secondsShown in e2e/specs/plugins-clock.spec.ts read an empty dial as not started. Drawing the length in #timer-time as a second reading removes that distinction and makes secondsShown report a length for an idle Timer.

Governs: `plugins/maibuk-clock/assets/ui/clock.js`, `e2e/specs/plugins-clock.spec.ts` symbol `drawTimerTime`

### The Pomodoro settings Command label is also the settings dialog title

The Pomodoro settings Command is labelled Pomodoro settings in plugins/maibuk-clock/manifest.json, and the Clock Frame titles its settings dialog with the same words. settingsDialog in e2e/specs/plugins-clock.spec.ts locates the dialog by that label. Renaming the dialog title alone leaves the lookup matching no element.

Governs: `plugins/maibuk-clock/manifest.js`, `e2e/specs/plugins-clock.spec.ts`

### The Stopwatch elapsed time carries no hundredths while Lap rows do

In plugins/maibuk-clock/assets/ui/clock.js, #stopwatch-digits draws formatStopwatch while each Laps row draws formatLap, which appends hundredths. elapsedTime in e2e/specs/plugins-clock.spec.ts targets #stopwatch-digits so its text cannot also match a Laps time. Matching the elapsed time by text instead can read a Laps row whose hundredths make it a different reading.

Governs: `plugins/maibuk-clock/assets/ui/clock.js`, `e2e/specs/plugins-clock.spec.ts`

### The Clock Stopwatch offers Reset only while it is paused

The Stopwatch panel in plugins/maibuk-clock/assets/ui/clock.html draws the Reset button only while the Stopwatch is paused. The test in e2e/specs/plugins-clock.spec.ts therefore runs the toggle Command to park it before it looks for Reset. Looking for Reset while it runs finds no button, and the Laps stay until Reset is pressed.

Governs: `plugins/maibuk-clock/assets/ui/clock.html`, `e2e/specs/plugins-clock.spec.ts`

### Saving an edited Alarm returns focus to its Edit button

In plugins/maibuk-clock/assets/ui/clock.js, closeEditor returns focus to the button that opened the dialog, which is the row Edit button after a save. The test in e2e/specs/plugins-clock.spec.ts tabs backwards from that button to reach the Alarm switch. Tabbing forward from Edit walks past the switch.

Governs: `plugins/maibuk-clock/assets/ui/clock.js`, `e2e/specs/plugins-clock.spec.ts` symbol `closeEditor`

### The Alarm editor title follows the hour cycle

In plugins/maibuk-clock/assets/ui/clock.js the Alarm editor title is the Edit label filled with the Alarm time in the current hour cycle, and a cycle switch redraws it. The test in e2e/specs/plugins-clock.spec.ts therefore finds the dialog by its role alone after the switch. Matching the title it opened with finds no dialog.

Governs: `plugins/maibuk-clock/assets/ui/clock.js`, `e2e/specs/plugins-clock.spec.ts`
