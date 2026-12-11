---
status: accepted
---

# Dictation decisions

Decisions in Dictation's editor side, the scratch-that history and Voice Command edits in src/components/editor/extensions/Dictation.ts and src/components/editor/editor-commands.ts, and in its Settings vocabulary editor. They were recovered from code comments under ADR 0045.

## Decisions

### The bullet list Voice Command's off runner ends whichever list the caret is in

In src/components/editor/editor-commands.ts, VOICE_RUNNERS gives editor.bulletList the off runner endActiveList, which ends a bullet or a numbered list. The generic spoken noun ("list", "lista") maps to the bullet Command, so "end list" must close a numbered list too. Making the off runner symmetric with listRunner("bulletList", "end") would leave a numbered list open when the author says "end list".

Governs: `src/components/editor/editor-commands.ts`

### Scratch that refuses a dictated entry that a non-dictation edit changed

In src/components/editor/extensions/Dictation.ts, the plugin's apply marks a DictatedRange dirty when a non-dictation transaction changes its text, and lastDictatedRange and mergeIntoOpenSentence refuse dirty entries. When unsure whether a span is still the author's dictation, scratch and merge refuse rather than delete or absorb typed text. Healing or ignoring the flag lets "scratch that" delete words the author typed.

Governs: `src/components/editor/extensions/Dictation.ts`

### Dictated lines that continue a sentence merge into one open entry that scratches back line by line

mergeIntoOpenSentence in src/components/editor/extensions/Dictation.ts joins a dictated piece that continues a sentence mid-sentence into the last history entry, tracking each finished line in lines, so the whole sentence counts as one toward MAX_DICTATED_SENTENCES. scratchDictation and lastDictatedRange then remove an entry without a sentence end one line at a time. Merging only happens when the last entry is a clean fragment in the same block with only whitespace between, so it never reaches over typed text or an author edit. Splitting every line into its own entry would let a long unfinished sentence push older sentences out of scratch reach.

Governs: `src/components/editor/extensions/Dictation.ts`

### Merging a dictated piece pulls the entry start back over an opener the same commit inserted

In mergeIntoOpenSentence (src/components/editor/extensions/Dictation.ts), history entries map their start with assoc +1, so an auto ¿ or ¡ inserted exactly at the entry start lands outside it. When openersInserted is set, the merge moves from back by one over that opener so one "scratch that" removes the whole sentence including its opener. The skip-if-present rule for openers guarantees a leading opener there is this commit's own. Dropping the pull-back leaves an orphan opener after scratch.

Governs: `src/components/editor/extensions/Dictation.ts`

### applyDictationEdits carries the stored marks across layout edits by hand

applyDictationEdits in src/components/editor/extensions/Dictation.ts saves state.storedMarks before applying a line and calls carryStoredMarks after each paragraph, line break, or list item edit. A layout edit moves the selection, and ProseMirror clears a transaction's stored marks when its selection changes, so without the carry a mark a Voice Command set ("bold") is lost on the text dictated into the new paragraph.

Governs: `src/components/editor/extensions/Dictation.ts`

### The dictated span starts at the caret mapped with assoc -1

applyDictationEdits in src/components/editor/extensions/Dictation.ts maps the starting caret through the transaction with tr.mapping.map(startPos, -1). With ProseMirror's default assoc of 1 the mapped start lands after the inserted text, so extractDictatedSentences gets an empty span and nothing enters the scratch history. Dropping the -1 silently disables "scratch that" and mark Voice Commands on dictated text.

Governs: `src/components/editor/extensions/Dictation.ts`

### Dictated history entries follow a reordered Task Item through taskListMoveMap, not tr.mapping

In the Dictation plugin's apply (src/components/editor/extensions/Dictation.ts), when a transaction reorders a Task List the history maps positions through taskListMoveMap(tr). Reordering replaces the list whole, and tr.mapping collapses every position inside it, which would make all entries in the list collapse and be dropped. Using plain tr.mapping there loses scratch history for dictated checklist items after a move.

Governs: `src/components/editor/extensions/Dictation.ts`

### Dictated entries map their start with assoc 1 and their end with assoc -1

The Dictation plugin's apply in src/components/editor/extensions/Dictation.ts maps each entry's from forward (assoc 1) and its to backward (assoc -1), so text inserted exactly at either edge stays outside the entry. Swapping or unifying the assoc values lets typed text be absorbed into a dictated entry, which then either deletes the typed text on scratch or marks the entry dirty.

Governs: `src/components/editor/extensions/Dictation.ts`

### On scratch the plugin pops the last history entry before pruning collapsed entries

In the Dictation plugin's apply (src/components/editor/extensions/Dictation.ts), a scratch meta first slices off the last entry, then filters out entries whose range collapsed. The just-deleted entry is still last and collapsed at that point; pruning first would remove it and the pop would then drop a live earlier sentence from scratch history.

Governs: `src/components/editor/extensions/Dictation.ts`

### The line showing a Dictation partial gets the has-dictation-partial class so the Placeholder steps aside

The Dictation plugin's decorations in src/components/editor/extensions/Dictation.ts add a node decoration with class has-dictation-partial to the textblock holding the partial widget. The Placeholder extension reads the document, and a widget is not document text, so on an empty line it keeps painting its placeholder over the partial; the class lets CSS hide it. Removing the node decoration brings the overlap back.

Governs: `src/components/editor/extensions/Dictation.ts`

### The Dictation Vocabulary edit focus effect depends only on the edited row index

DictationVocabularySection in src/components/settings/DictationVocabularySection.tsx moves focus into the Edit form when editingIndex is set and back to the row's Edit button when it clears, never to body. The effect depends on editingIndex alone; adding the edited fields' values makes it rerun on each keystroke and pull focus to the heard field while the author types in the written one.

Governs: `src/components/settings/DictationVocabularySection.tsx`

### A Dictation Model load for another language replaces the loaded engine

In src-tauri/src/dictation/commands.rs, DictationState.loaded stores model id, language, and engine together, and dictation_load replaces the entry when id or language differs. Multilingual models read the language at load time, so reusing an engine loaded for another language transcribes in the wrong language. Dropping language from the cached entry serves stale language output instead of reloading.

Governs: `src-tauri/src/dictation/commands.rs` symbol `DictationState.loaded`

### Moonshine CRC32C checksums use base64 of four big-endian bytes

In src-tauri/src/dictation/crc32c.rs, Crc32c.digest_base64 encodes the four big-endian CRC32C bytes with standard base64, as Moonshine publishes per file. Model download verification in src-tauri/src/dictation/models.rs compares this digest with the catalog checksum. Emitting hex or little-endian bytes rejects every valid Moonshine model file.

Governs: `src-tauri/src/dictation/crc32c.rs` symbol `Crc32c.digest_base64`

### Moonshine mutable lines map to deduped partials and immutable finals

In src-tauri/src/dictation/engine/lines.rs, LineMapper maps the Moonshine one mutable line model to protocol partials and finals, tracks finished line ids, and dedupes unchanged partial text. Moonshine reports one mutable line whose text changes, and a finished line stays finished even if the engine reports it again. Removing the finished set emits repeated or rewritten finals for a line the protocol treats as complete.

Governs: `src-tauri/src/dictation/engine/lines.rs` symbol `LineMapper`

### MoonshineEngine is Send only because its handles stay behind the engine Mutex

In src-tauri/src/dictation/engine/moonshine.rs, MoonshineEngine holds plain integer C handles and implements Send unsafely. The handles stay safe only while every use sits behind the Mutex in SharedEngine that owns the boxed engine. Moving a handle across threads without that Mutex races accesses to one C transcriber and stream.

Governs: `src-tauri/src/dictation/engine/moonshine.rs` symbol `MoonshineEngine`

### Moonshine load pins ONNX Runtime to one thread

In src-tauri/src/dictation/engine/moonshine.rs, MoonshineEngine load sets MOONSHINE_ORT_SINGLE_THREAD to 1 before loading files, because Moonshine models already select the language in their files. Without the setting, ONNX Runtime spins five to seven cores for Tiny English. Removing the setting trades dictation CPU use for a multi-core spin during every session.

Governs: `src-tauri/src/dictation/engine/moonshine.rs` symbol `MoonshineEngine`

### Moonshine finish transcribes once after stream stop

In src-tauri/src/dictation/engine/moonshine.rs, SpeechEngine finish for MoonshineEngine stops the stream and then transcribes once before freeing it. After stop, that transcribe drains leftover audio with every line complete, so the tail of the final phrase reaches the editor. Freeing the stream right after stop discards audio the engine has not yet reported.

Governs: `src-tauri/src/dictation/engine/moonshine.rs` symbol `SpeechEngine`

### libmoonshine loads from the installed lib dir, an override, or the vendored copy

In src-tauri/src/dictation/engine/moonshine_ffi.rs, library_candidates returns the MAIBUK_MOONSHINE_LIB override, libmoonshine.so beside the installed binary lib directory and in the binary folder, and the vendored copy in debug builds. Installed deb, rpm, AppImage, and Arch builds place libmoonshine.so and libonnxruntime.so.1 under lib/maibuk, and libmoonshine RUNPATH is $ORIGIN. Simplifying candidates to the vendored path makes installed builds report the library missing.

Governs: `src-tauri/src/dictation/engine/moonshine_ffi.rs` symbol `library_candidates`

### Moonshine FFI loads only trusted app shipped library candidates

In src-tauri/src/dictation/engine/moonshine_ffi.rs, load_from_candidates loads a candidate with Library::new only from library_candidates paths. Those paths are the author environment override, the installed app lib directory, and the vendored copy pinned with the app. Pointing a candidate at downloadable or webview supplied code turns dictation support into arbitrary local code loading.

Governs: `src-tauri/src/dictation/engine/moonshine_ffi.rs` symbol `load_from_candidates`

### Moonshine handle calls signal errors with negative returns

In src-tauri/src/dictation/engine/moonshine_ffi.rs, Api.check_handle treats a nonnegative return as a valid handle and a negative return as an error. Handle creating libmoonshine calls return a nonnegative handle, with handle zero valid, and errors are negative. Treating zero as failure rejects a valid handle and treating negative codes as handles passes error codes into later C calls.

Governs: `src-tauri/src/dictation/engine/moonshine_ffi.rs` symbol `Api.check_handle`

### Moonshine stream calls signal errors with any nonzero return

In src-tauri/src/dictation/engine/moonshine_ffi.rs, Api.check_status treats zero as success and any nonzero return as an error for stream operations. Libmoonshine stream calls do not reserve one error value, so nonzero codes carry the failure. Checking for one specific nonzero value lets other error codes pass as success and hides engine failures.

Governs: `src-tauri/src/dictation/engine/moonshine_ffi.rs` symbol `Api.check_status`

### A transcript with no lines returns an empty slice instead of a null slice

In src-tauri/src/dictation/engine/moonshine_ffi.rs, lines returns an empty slice when the transcript or its lines pointer is null or the count is zero. Libmoonshine returns a null lines pointer before any line exists, and slice creation from a null pointer is undefined behavior even at length zero. Removing the guard creates an invalid slice from a routine empty transcript.

Governs: `src-tauri/src/dictation/engine/moonshine_ffi.rs` symbol `lines`

### Silero VAD windows hold 512 samples

In src-tauri/src/dictation/engine/sherpa.rs, VAD_WINDOW is 512 because Silero reads its input in windows of this many samples. Canary accept feeds the detector chunks of exactly VAD_WINDOW samples and passes the same value as window_size. Choosing another window size feeds the detector samples outside the window shape Silero expects.

Governs: `src-tauri/src/dictation/engine/sherpa.rs` symbol `VAD_WINDOW`

### Transducer finish feeds silence so trailing words emit

In src-tauri/src/dictation/engine/sherpa.rs, TAIL_SILENCE_SAMPLES is 12800 samples of silence fed in Transducer finish before input_finished. The streaming transducer emits trailing words only after silence follows the last audio. Skipping the tail silence drops the end of the last phrase from the final transcript.

Governs: `src-tauri/src/dictation/engine/sherpa.rs` symbol `TAIL_SILENCE_SAMPLES`

### SherpaEngine is Send only because its handles stay behind the engine Mutex

In src-tauri/src/dictation/engine/sherpa.rs, SherpaEngine implements Send unsafely for sherpa-onnx handles. The unsafe impl holds only while every handle use sits behind the Mutex in SharedEngine that owns the boxed engine. Sharing a sherpa-onnx recognizer or stream across threads without that Mutex races native calls on one recognizer.

Governs: `src-tauri/src/dictation/engine/sherpa.rs` symbol `SherpaEngine`

### Canary finish pads the partial VAD window with silence

In src-tauri/src/dictation/engine/sherpa.rs, Canary finish resizes the pending tail to VAD_WINDOW with silence before accept_waveform and flush. The detector sees audio only in complete windows, so an unpadded partial window at dictation end never reaches it. Dropping the pad loses the last under-window samples of speech from the final segment.

Governs: `src-tauri/src/dictation/engine/sherpa.rs` symbol `Canary`

### Each canary dictation starts with a fresh Silero detector

In src-tauri/src/dictation/engine/sherpa.rs, SherpaEngine start creates a new VoiceActivityDetector for canary dictation. The detector holds audio it has not closed yet, so reuse carries an unclosed segment from the previous dictation into the next one. Reusing the detector merges speech across sessions and can emit the earlier session tail as a later final.

Governs: `src-tauri/src/dictation/engine/sherpa.rs` symbol `SherpaEngine`

### Errno 28 ENOSPC maps a model download io error to DiskFull

In src-tauri/src/dictation/models.rs, io_error maps raw OS error 28, ENOSPC, to ErrorCode::DiskFull and other io errors to DownloadFailed. The numeric check names the Linux no space left errno that the io error path does not separate here. Collapsing the check reports a full disk as a generic download failure and hides the remedy from the author.

Governs: `src-tauri/src/dictation/models.rs` symbol `io_error`

### Model verify checks the completion marker and file sizes after install CRC

In src-tauri/src/dictation/models.rs, verify requires the completion marker and every file at its catalog size, with full CRC32C verification running at install in download. The marker exists only after every file downloads, verifies size and CRC32C, and renames into place. Checking size alone without the marker accepts a partial folder, and trusting the marker alone accepts a truncated file.

Governs: `src-tauri/src/dictation/models.rs` symbol `verify`

### Capture opens on the runner thread because cpal streams stay on their creating thread

In src-tauri/src/dictation/runner.rs, Runner::spawn opens the audio source inside the spawned runner thread and signals readiness before audio flows. CPAL streams stay on the thread that made them, so opening capture on the caller thread strands the stream away from the loop that reads it. Moving open out of the thread breaks capture ownership and can fail or stall the stream.

Governs: `src-tauri/src/dictation/runner.rs` symbol `Runner::spawn`

### An engine panic ends dictation instead of the app

In src-tauri/src/dictation/runner.rs, the guarded closure in Runner::spawn wraps engine calls in catch_unwind and reports EngineCrashed. A panic inside a native backed engine call otherwise unwinds the runner thread and leaves dictation without a stopped message. Removing the guard turns an engine failure into a thread panic instead of an ended dictation session with an error event.

Governs: `src-tauri/src/dictation/runner.rs` symbol `Runner::spawn`

### Stopping drains queued capture samples before engine finish

In src-tauri/src/dictation/runner.rs, after the main loop ends, Runner::spawn drains queued capture samples through the resampler and engine before finish. Stopping ends the loop, not transcription, and samples queued in the meantime are the tail of the last phrase. Finishing without draining loses the end of the sentence the author just spoke.

Governs: `src-tauri/src/dictation/runner.rs` symbol `Runner::spawn`

### Conformance CPU time reads utime and stime from proc self stat

In src-tauri/src/dictation/runner.rs, cpu_seconds reads fields 11 and 12 after the comm field in proc self stat, which are fields 14 and 15 overall, and divides ticks by 100. The comm field can contain spaces and parentheses, so parsing resumes after its closing parenthesis, and 100 ticks per second converts utime plus stime to seconds. Reading different fields or a different divisor reports wrong CPU use for a conformance run.

Governs: `src-tauri/src/dictation/runner.rs` symbol `cpu_seconds`

### Multilingual conformance runs are named with a language suffix for the scorer

In src-tauri/src/dictation/runner.rs, language_runs gives a single language model its id as the run name and a multilingual model a run name formed from its id and language. The conformance scorer reads transcripts under those run names, so a multilingual model needs one differently named run per language it serves. Dropping the suffix merges or overwrites transcripts for different languages of one model.

Governs: `src-tauri/src/dictation/runner.rs` symbol `language_runs`

### The Dictation protocol fixtures mirror the Rust protocol tests

The events constant in src/test/unit/features/dictation/protocol-parity.test.ts holds typed literals for the same JSON read by the tests in src-tauri/src/dictation/protocol.rs. A TypeScript protocol change fails typecheck on those literals, and serde drift fails the Rust round-trip. Replacing the literals with values derived from one side removes the drift check between the two protocols.

Governs: `src/test/unit/features/dictation/protocol-parity.test.ts`

### The Dictation Session notifies subscribers only when its snapshot changes

In src/features/dictation/session.ts, set() notifies subscribers only when a snapshot patch changes a value. Editors re-register whenever TipTap recreates them, and notifying on every register re-renders editors into a loop that stalls route changes. Always notifying brings that loop back.

Governs: `src/features/dictation/session.ts`

### Voice Command vocabulary gates derive their languages from the model catalog

In src/test/unit/features/dictation/voice-commands.test.ts, LANGUAGES derives every language from MODEL_CATALOG instead of listing languages by hand. The vocabulary tests iterate LANGUAGES and require a full VOICE_VOCABULARY for each one, so a language added to the catalog without a vocabulary fails the gate. Hardcoding the list would let a new catalog language ship without a vocabulary and leave the gate green.

Governs: `src/test/unit/features/dictation/voice-commands.test.ts`

### App-tier whole-line dictation phrases are checked against the production interpreter

In src/test/unit/features/dictation/phrase-conformance.test.ts, the app-tier whole-line phrases (issue #324) are each recorded whole and scored whole, never inferred. Every line was checked against the production interpreter: each is a whole-line voice_command or a Click by Name the registry really derives (defaultWholeLinePhrases), including the Spanish labels. Adding a line the interpreter does not derive asserts coverage the production registry never had.

Governs: `src/test/unit/features/dictation/phrase-conformance.test.ts`

### bindCycleDictationShortcut in e2e/specs/dictation.spec.ts binds Alt+L through the Shortcut Editor because the Command has no Default Shortcut

Cycle Dictation language has no Default Shortcut in the command registry. bindCycleDictationShortcut in e2e/specs/dictation.spec.ts therefore opens the real Shortcut Editor and records Alt+L there, which is the only way the Command receives a key. Pressing Alt+L without that binding cycles nothing.

Governs: `e2e/specs/dictation.spec.ts`

### Switching Dictation Language tabs in e2e/specs/dictation-spoken-punctuation.spec.ts remounts the panel and re-collapses the Spoken punctuation list

Switching language tabs remounts the Dictation panel in the settings UI. The list therefore starts collapsed again after a switch, so the test in e2e/specs/dictation-spoken-punctuation.spec.ts expands the English list a second time before asserting its switch. Assuming the expanded list survives the switch fails on the remount.

Governs: `e2e/specs/dictation-spoken-punctuation.spec.ts`
