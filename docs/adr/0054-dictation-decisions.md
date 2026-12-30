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

In src-tauri/src/dictation/models.rs, io_error maps ErrorKind::StorageFull to ErrorCode::DiskFull and other io errors to DownloadFailed. The kind covers Linux and Windows, whose raw no space left codes differ. Collapsing the check reports a full disk as a generic download failure and hides the remedy from the author.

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

### The Dictation Session notifies subscribers only when its snapshot changes

In src/features/dictation/session.ts, set() notifies subscribers only when a snapshot patch changes a value. Editors re-register whenever TipTap recreates them, and notifying on every register re-renders editors into a loop that stalls route changes. Always notifying brings that loop back.

Governs: `src/features/dictation/session.ts`

### The Dictation Model catalog in catalog.ts is generated data with pinned sources

src/features/dictation/catalog.ts states that catalog.json is generated by scripts/gen-dictation-catalog.mjs from pinned Moonshine metadata and pinned Hugging Face files, recommended models first. Adding a language or model size is a new catalog entry and needs no other code change. Editing catalog.json by hand is overwritten on regeneration, and the Spanish streaming Moonshine entries carry lowercase unpunctuated capabilities because those models output no punctuation.

Governs: `src/features/dictation/catalog.ts`

### crc32c.ts implements CRC32C because Moonshine publishes that checksum per model file

src/features/dictation/crc32c.ts builds the Castagnoli table used by createCrc32c. Moonshine publishes a CRC32C checksum for each model file in the catalog. Switching to another CRC variant makes every model file fail checksum verification.

Governs: `src/features/dictation/crc32c.ts`

### digestBase64 returns big-endian bytes in the catalog checksum format in crc32c.ts

digestBase64 on the Crc32c interface in src/features/dictation/crc32c.ts encodes the four big-endian checksum bytes as base64. The catalog stores checksums in that format and validateCatalog requires four byte base64 values. Changing the byte order or encoding makes valid downloads fail comparison with the catalog.

Governs: `src/features/dictation/crc32c.ts`

### createCrc32c is incremental so downloads are checked as chunks arrive

createCrc32c in src/features/dictation/crc32c.ts returns an object whose update method folds bytes in as they arrive. A model download streams in chunks and checks its CRC32C during the download instead of holding the whole file in memory. Replacing it with a one-shot function forces buffering the full download before verification.

Governs: `src/features/dictation/crc32c.ts`

### createFieldTarget edits plain fields through native browser editing in field-target.ts

createFieldTarget in src/features/dictation/field-target.ts applies dictated lines through the browser editing commands that join the field native undo stack. That path makes common.undo undo a dictated line and makes scratch that remove it the same way. Setting the field value directly gives dictated text no native undo step.

Governs: `src/features/dictation/field-target.ts`

### The field edit fallback in replaceRange uses the prototype native setter for React controlled fields

replaceRange in src/features/dictation/field-target.ts falls back to the element prototype value setter and dispatches an input event when native editing is refused, unavailable in jsdom, or has no selection API. React controlled inputs notice state changes through that setter. Assigning el.value directly leaves the React value stale and the field reverts.

Governs: `src/features/dictation/field-target.ts`

### Field targets never show Dictation partial text in field-target.ts

showPartial on the target built by createFieldTarget in src/features/dictation/field-target.ts is intentionally empty. Search filters and inline renames react to field values, so partial text would churn them under an unfinished line. Writing partials into the field makes filtering and renaming flicker while the author speaks.

Governs: `src/features/dictation/field-target.ts`

### Secret field targets get no voice member in field-target.ts

createFieldTarget in src/features/dictation/field-target.ts spreads the voice member only when the field kind is not secret. Undo and redo detect their effect by comparing field values, which would read a password back. Formatting commands also have nothing to act on in a secret field.

Governs: `src/features/dictation/field-target.ts`

### installDictationFieldTracker registers at most one plain field target in field-target.ts

installDictationFieldTracker in src/features/dictation/field-target.ts owns the single current field target for a document, with no per-component hooks. The focused text field with the caret is the Dictation Session target. Registering a target per component leaves competing targets when focus moves between fields.

Governs: `src/features/dictation/field-target.ts`

### Field tracking registers the new target before unregistering the old one in field-target.ts

track in src/features/dictation/field-target.ts registers and focuses the new field target before calling unregister on the old one. The Dictation Session therefore never observes a moment with no target during a focus change. Unregistering first stops dictation mid-sentence when the caret moves to another field.

Governs: `src/features/dictation/field-target.ts`

### Field tracking adopts a field focused before install in field-target.ts

installDictationFieldTracker in src/features/dictation/field-target.ts checks the active element at install time in addition to listening for focusin. A dialog field that receives autofocus before installation never fires focusin again. Waiting for the event leaves dictation with no target until focus moves.

Governs: `src/features/dictation/field-target.ts`

### A field target stays registered after losing the caret until uninstall in field-target.ts

The uninstall closure in installDictationFieldTracker in src/features/dictation/field-target.ts is the only path that unregisters the current field target. isAvailable already turns false when the field loses the caret, so the target parks without ending the Session. Unregistering on blur stops dictation when focus moves to a dialog button.

Governs: `src/features/dictation/field-target.ts`

### dictationHub holds early editor registrations until the Dictation Session attaches

src/features/dictation/hub.ts keeps targets registered through dictationHub before the async dictation runtime exists. attachSession registers every kept target with the Dictation Session and restores the last focus. Registering editors only with the Dictation Session loses every editor that mounts before the runtime attaches.

Governs: `src/features/dictation/hub.ts`

### PhraseTable is built once per Dictation Language and reused per line in interpreter.ts

PhraseTable in src/features/dictation/interpreter.ts holds the prebuilt token tries for one Dictation Language. Building the tries once keeps per-line interpretation to a trie walk over a finished line. Rebuilding the table for each line repeats the phrase insert work on the dictation path.

Governs: `src/features/dictation/interpreter.ts`

### PhraseTableOptions.capabilities sets Spoken Punctuation entry defaults in interpreter.ts

PhraseTableOptions.capabilities in src/features/dictation/interpreter.ts is passed by buildPhraseTable to isEntryEnabled in src/features/dictation/spoken-punctuation.ts. An author entry switch wins; otherwise defaultEntryEnabled leaves layout entries on everywhere and turns spoken punctuation entries off only where the Dictation Model capabilities say the model already punctuates. Dropping the field falls back to NO_PUNCTUATION_CAPABILITIES, so spoken punctuation entries stay on for a punctuating model.

Governs: `src/features/dictation/interpreter.ts`

### InterpretInput.before carries at most 256 characters before the caret in interpreter.ts

InterpretInput.before in src/features/dictation/interpreter.ts is bounded text of at most 256 characters. The bound mirrors FIELD_BEFORE_LIMIT in src/features/dictation/plain-text.ts and BEFORE_CARET_LIMIT in the editor Dictation extension, so every target hands the interpreter the same caret context. Passing the whole document makes sentence casing and opener checks scan unbounded text on every line.

Governs: `src/features/dictation/interpreter.ts`

### lastSentenceEndIndex gives interpreter.ts one shared sentence boundary rule

lastSentenceEndIndex and findSentenceStartOffset in src/features/dictation/interpreter.ts define a sentence end as a period, question mark, exclamation mark, or hard break. The editor target, the plain text field target, and the orphan copy path import findSentenceStartOffset instead of copying the rule. Divergent copies make scratch, casing, and sentence starts disagree between targets.

Governs: `src/features/dictation/interpreter.ts`

### SENTENCE_START_SKIP_MARKS in interpreter.ts lists marks a sentence opener never precedes

SENTENCE_START_SKIP_MARKS in src/features/dictation/interpreter.ts holds opening quotes and parentheses that stepPastOpeningMarks skips at a sentence start. An inserted opener goes after those marks, never before them. Treating an opener as sentence text puts punctuation before an opening quote.

Governs: `src/features/dictation/interpreter.ts`

### Verbatim targets skip Vocabulary and Spoken Punctuation but keep whole-line checks in interpreter.ts

interpret in src/features/dictation/interpreter.ts uses the raw tokens for a verbatim target, so the Dictation Vocabulary pass does not run. Voice Command, Click by Name, and scratch checks still run on those tokens, and the remaining text inserts as heard with no Spoken Punctuation. Treating verbatim as a plain early return stops whole-line phrases from acting in phrase editor fields.

Governs: `src/features/dictation/interpreter.ts`

### A scratch result clears sentence charges but keeps the all caps lock in interpreter.ts

interpret in src/features/dictation/interpreter.ts returns capitalizeNext and noSpaceNext cleared after a scratch result while keeping state.allCaps. The cleared charges belonged to the text scratch removes, and the text before the caret decides the next word. Keeping those charges capitalizes or joins the next sentence wrongly, and clearing the caps lock ignores an author mode that spans lines.

Governs: `src/features/dictation/interpreter.ts`

### Capabilities decide Spanish openers at interpret time in interpreter.ts

interpret in src/features/dictation/interpreter.ts reads capabilities only to set modelInsertsMarks for Spanish question and exclamation openers. buildPhraseTable already put only acting entries into the table, using capabilities when it set entry defaults. Filtering the table again here double-applies capabilities and drops entries the author enabled.

Governs: `src/features/dictation/interpreter.ts`

### literal in interpreter.ts escapes only a following phrase and otherwise stays as prose

interpret in src/features/dictation/interpreter.ts keeps a literal match only when the token after it starts a matched phrase, while capitalize acts on the next word anywhere. A modifier with no following word stays as prose text. Making literal always act deletes an ordinary spoken word literal from the sentence.

Governs: `src/features/dictation/interpreter.ts`

### Only mark matches drop adjacent model punctuation in interpreter.ts

interpret in src/features/dictation/interpreter.ts drops model punctuation before a match only for mark actions. Layout phrases and next-word modifiers add no mark, so punctuation before them belongs to the preceding prose, while a spoken mark replaces adjacent model punctuation. Dropping punctuation for every match swallows sentence punctuation the author dictated as prose.

Governs: `src/features/dictation/interpreter.ts`

### A pending modifier protects its word from Spoken Punctuation in interpreter.ts

interpret in src/features/dictation/interpreter.ts frees any longer phrase starting at a modifier target word by removing its skip entries. The modifier writes that word as prose, as when literal coma writes coma. Leaving the phrase match in place turns the protected word into the punctuation it was meant to escape.

Governs: `src/features/dictation/interpreter.ts`

### Label phrases are supplied per language and never come from interpolating labels

labelPhrase in src/features/dictation/label-phrases.ts returns a Plugin Command label only for a language its declaration supplies and a core label only when it is a string without interpolation. A Plugin thus never acquires a spoken phrase in a language it did not declare, and a label such as a lookup template never becomes a spoken phrase. Supplying a fallback language or dropping the interpolation check makes Commands answer to phrases their authors never declared.

Governs: `src/features/dictation/label-phrases.ts`

### An undefined language means no downloaded Dictation Model and null means Auto

nextDictationLanguage in src/features/dictation/language.ts returns undefined when no Dictation Model is installed and null for Auto. The distinction lets the language cycle announce that a model must be downloaded instead of selecting Auto with nothing to listen with. Returning null for both cases selects a language that cannot run.

Governs: `src/features/dictation/language.ts`

### setDictationLanguage reads the newest stored choice after loading the runtime

setDictationLanguage in src/features/dictation/language.ts passes the store's current languageOverride to the session after awaiting the runtime. A newer picker or Command choice that arrives during the load then wins. Passing the original argument would overwrite that newer choice with a stale one.

Governs: `src/features/dictation/language.ts`

### MAX_NUMBER_WORDS caps the number word scan above the longest number in range

MAX_NUMBER_WORDS in src/features/dictation/number-words.ts is 24 while the longest number in range is 18 words in English. The cap bounds the longest prefix search while leaving headroom for the longer Spanish forms. Lowering the cap to the English length can cut off a valid Spanish number, and removing it makes every line scan unbounded.

Governs: `src/features/dictation/number-words.ts`

### Spoken Punctuation phrases count in conflicts even when switched off

voiceConflict in src/features/dictation/phrase-conflicts.ts checks every Spoken Punctuation entry, including switched off ones, because the escape word entry turns the rest of a line into text and Spoken Punctuation phrases are never Commands. Skipping disabled entries lets a Voice Command claim a phrase the Interpreter reads as punctuation or literal text. The conflict check therefore refuses the phrase regardless of the entry switch.

Governs: `src/features/dictation/phrase-conflicts.ts`

### A candidate phrase is also checked against phrases it would cover through filler matching

voiceConflict in src/features/dictation/phrase-conflicts.ts additionally builds a table holding only the candidate phrase and tests other Commands phrases against it. A phrase such as the Spanish for put bold also hears the same words with filler, so it can cover another Command phrase the forward check never sees. Removing the reverse check accepts a custom phrase that shadows an existing Voice Command.

Governs: `src/features/dictation/phrase-conflicts.ts`

### Click by Name owns phrases starting with a click word except a Command own default

voiceConflict in src/features/dictation/phrase-conflicts.ts refuses a custom Voice Command starting with a Click by Name word because Click by Name owns those lines and such a Command would never run. A Command own default keeps its phrase, as the Spanish focus labels beginning with the click word do. Refusing defaults breaks those focus Commands, and allowing customs creates phrases that can never fire.

Governs: `src/features/dictation/phrase-conflicts.ts`

### A new escape word must not shadow an existing Voice Command

aliasConflict in src/features/dictation/phrase-conflicts.ts refuses a literal entry alias that starts an existing Voice Command phrase. The Interpreter reads the rest of a line after the escape word as text, so the shadowed Command would stop running. Accepting the alias silently disables that Voice Command.

Governs: `src/features/dictation/phrase-conflicts.ts`

### MAX_DICTATED_SENTENCES caps how far back scratch that reaches

MAX_DICTATED_SENTENCES in src/features/dictation/plain-text.ts is 10, and recordFieldInsert keeps only the last that many dictated sentence entries, so scratch that reaches back at most that many sentences and the history stays bounded. The editor history in src/components/editor/extensions/Dictation.ts shares the same cap. Removing the cap lets scratch reach arbitrarily old dictation, and counting lines rather than sentences would push older sentences out of reach sooner.

Governs: `src/features/dictation/plain-text.ts`

### Sentence splitting mirrors the Interpreter boundary rule for scratch removal

splitSliceIntoSentences in src/features/dictation/plain-text.ts shares the Interpreter sentence boundary rule and assigns a hard break to the sentence after it and spaces after a mark to the next sentence. Scratching a sentence therefore removes its leading break and leaves no trailing space. Changing the assignment leaves an orphan break or trailing space after scratch.

Governs: `src/features/dictation/plain-text.ts`

### FIELD_BEFORE_LIMIT keeps Dictation context reads constant size

FIELD_BEFORE_LIMIT in src/features/dictation/plain-text.ts limits the text read before the caret to 256 characters. Dictation context reads stay constant size even in a very long field. Raising or removing the limit makes every finished line copy an unbounded field.

Governs: `src/features/dictation/plain-text.ts`

### Edited field positions void the earlier dictated sentences

recordFieldInsert in src/features/dictation/plain-text.ts drops the earlier field sentences when the author edited the field or a line replaced a selection. Positions from before that change no longer hold, so the old sentences can never be scratched. Keeping them lets scratch remove text at positions that now belong to the author writing.

Governs: `src/features/dictation/plain-text.ts`

### Dictation mapping uses the selection end as the head length at a collapsed caret

recordFieldInsert in src/features/dictation/plain-text.ts treats plan.to as the head length because Dictation lands at a collapsed caret and a replaced selection collapses the same way. The mapping of earlier sentences therefore starts from the selection end. Using a different anchor shifts every mapped dictated position.

Governs: `src/features/dictation/plain-text.ts`

### A failed Dictation runtime build is retried instead of disabling Dictation for the run

getDictation in src/features/dictation/runtime.ts clears the cached runtime promise when build fails because a worker or native host failed to load. The next call builds again instead of reusing the rejection for the whole run. Caching the failure disables Dictation until the app restarts.

Governs: `src/features/dictation/runtime.ts`

### A loaded Dictation Model unloads 180 seconds after Dictation stops

DICTATION_IDLE_UNLOAD_MS in src/features/dictation/runtime.ts releases a loaded model 180000 ms after Dictation stops because a speech model holds tens to hundreds of MB and most writing happens between dictations. The next start loads it again behind the loading status. Keeping the model loaded wastes memory for the whole writing session.

Governs: `src/features/dictation/runtime.ts`

### withIdleUnload returns the host own promise so settle timing is unchanged

The after helper in withIdleUnload in src/features/dictation/runtime.ts returns the host promise itself and rides the unload bookkeeping alongside it. Callers see the same settle timing as without the wrapper. Returning a chained promise changes when awaiting code resumes relative to the host operation.

Governs: `src/features/dictation/runtime.ts`

### modelFor refuses a language with no model before altering a running Session

modelFor in src/features/dictation/runtime.ts returns null before setting the selected model, selected language, or phrase tables when a language has no model. A Phrase Recording asks before it pauses anything, so a missing model leaves the running Session model and tables alone. Publishing the lookup first would rebuild the tables for a recording that never starts.

Governs: `src/features/dictation/runtime.ts`

### modelFor does not reset Interpreter state because a recording pause is silent

modelFor in src/features/dictation/runtime.ts leaves interpreterState untouched, since a stop resets it through the stopped notice and a Phrase Recording pause sends no notice. The all-caps lock therefore outlives a recording pause. Resetting here turns the lock off whenever a phrase is recorded mid-session.

Governs: `src/features/dictation/runtime.ts`

### An installed model and its selection are published together

install in src/features/dictation/runtime.ts adds the installed model and its per-language selection in one store update. Overlapping downloads then see the first completion before the asynchronous installed-model refresh finishes. Publishing in two steps lets a second download conclude the language still has no model and overwrite the selection.

Governs: `src/features/dictation/runtime.ts`

### showPartial displays a line without changing the document

showPartial on DictationTarget in src/features/dictation/session.ts shows the in-progress line and clears it with an empty string, and it never changes the document. A partial is therefore preview text, not an edit. Rendering it as document content dirties the field and enters undo history for words that may never finish.

Governs: `src/features/dictation/session.ts`

### before returns at most 256 characters and never the whole document

before on DictationTarget in src/features/dictation/session.ts returns at most 256 characters before the caret, mirroring FIELD_BEFORE_LIMIT in src/features/dictation/plain-text.ts. The Interpreter gets its bounded context without a whole document read per line. Returning the whole field makes dictation cost grow with field length.

Governs: `src/features/dictation/session.ts`

### apply lands one finished line as one undo step

apply on DictationTarget in src/features/dictation/session.ts applies one finished line as one undo step. A single spoken line is therefore removed or restored as one action, matching scratch and mark Voice Commands on dictated text. Applying edits separately fragments one line across several undo steps.

Governs: `src/features/dictation/session.ts`

### An unavailable target is treated as absent by the Session

isAvailable on DictationTarget in src/features/dictation/session.ts is false while the target is hidden behind the topmost modal layer or no longer holds the caret. The Session treats such a target as absent when picking the active target. Ignoring the flag types into a field behind a dialog or one that lost the caret.

Governs: `src/features/dictation/session.ts`

### A verbatim target takes each line as heard with no punctuation or Vocabulary

verbatim on DictationTarget in src/features/dictation/session.ts marks phrase editors that take each line as heard. No Spoken Punctuation and no Dictation Vocabulary processing applies to those lines. Routing them through the Interpreter rewrites the very phrases the author is recording.

Governs: `src/features/dictation/session.ts`

### A secret target refuses dictated text without reading or showing it

secret on DictationTarget in src/features/dictation/session.ts marks a password field whose dictated text is refused. The Session never reads, shows, or copies text for such a target, including its context before the caret. Treating it as a normal field leaks a password into the document, partials, or clipboard.

Governs: `src/features/dictation/session.ts`

### DictationTarget voice runs a Voice Command by polarity, or none when absent

voice on DictationTarget in src/features/dictation/session.ts runs one Voice Command on the target editor, with the run polarity picking a mark set or unset runner and an empty outcome meaning an action with nothing to do, while a target without voice runs none and the Session reports it unavailable. Ignoring polarity runs a mark the wrong way, and treating an absent voice as text inserts the spoken phrase instead of announcing that nothing ran.

Governs: `src/features/dictation/session.ts`

### scratch removes the last dictated sentence as one undo step

scratch on DictationTarget in src/features/dictation/session.ts removes the last dictated sentence as one undo step and absent targets ignore scratch. One spoken scratch therefore undoes one sentence. Applying scratch edits piecemeal or on absent targets removes the wrong text.

Governs: `src/features/dictation/session.ts`

### resetScratch drops dictated history so scratch never crosses editors

resetScratch on DictationTarget in src/features/dictation/session.ts drops the dictated history when focus moves. Scratch can therefore never reach into another editor and delete its text. Omitting the reset lets a spoken scratch in one field erase dictation recorded in another.

Governs: `src/features/dictation/session.ts`

### An empty Voice Command is announced and does not count as a run in stats

The voice_command_empty notice in SessionNotice in src/features/dictation/session.ts reports a Voice Command such as undo on an empty history that had nothing to do. The live region says so and the stats do not count it as a run. Counting it as a run inflates the Voice Command statistics with actions that changed nothing.

Governs: `src/features/dictation/session.ts`

### An unavailable Voice Command counts as unavailable in stats

The voice_command_unavailable notice in SessionNotice in src/features/dictation/session.ts reports a Voice Command with no live binding on the current target. The live region says so and the stats count it as unavailable rather than as a run or a refusal. Folding it into either category misreports why the Command did not act.

Governs: `src/features/dictation/session.ts`

### A gate refused Voice Command counts as refused in stats

The voice_command_refused notice in SessionNotice in src/features/dictation/session.ts reports a Voice Command refused by an open dialog or the Tutorial gate. The live region says so and the stats count it as refused. Counting it as unavailable or as a run hides gate refusals in the statistics.

Governs: `src/features/dictation/session.ts`

### HANDOFF_LIMIT_MS bounds how long a navigating Voice Command waits for an editor

HANDOFF_LIMIT_MS in src/features/dictation/session.ts is how long a navigating Voice Command waits for an editor to take the caret on the new screen. The wait is long enough for a route change plus an editor mount on a slow phone and short enough that a forgotten microphone does not stay on forever. Shortening it drops lines on slow devices, and removing it leaves the microphone listening with nowhere to type.

Governs: `src/features/dictation/session.ts`

### Orphan text renders layout edits as line breaks with the Interpreter opener rule

editsToOrphanText in src/features/dictation/session.ts renders layout edits as line breaks for the orphan path with no editor target. It inserts an opener at the start of its sentence in the text built so far using the Interpreter boundary rule. Using a different boundary rule puts the opener in the wrong sentence of the copied text.

Governs: `src/features/dictation/session.ts`

### A Phrase Recording owns the host and a stop during it clears resumption

The Recording state in createDictationSession in src/features/dictation/session.ts holds the host while a Phrase Recording runs, and resume records whether a Session was listening when it began. A stop during the recording clears resume so nothing restarts. Keeping resume set turns the microphone back on after the author stopped Dictation.

Governs: `src/features/dictation/session.ts`

### Host output drains into a finished recording and never reaches the Session target

The draining flag in createDictationSession in src/features/dictation/session.ts marks the span from a recording settling until its host has stopped. Whatever the host still emits in that span is the recording flush of a line in progress. Letting it through types recording audio into the Session target editor.

Governs: `src/features/dictation/session.ts`

### Session started and stopped notices stay silent around a Phrase Recording

The quiet flag in createDictationSession in src/features/dictation/session.ts silences the Session own started and stopped notices around a Phrase Recording. The recording field says what happened, and a resumed Session is the one the author already had. Announcing the pause and resume talks over the recording result and reports a stop that never happened.

Governs: `src/features/dictation/session.ts`

### Live and queued finished lines share one code path

applyFinishedLine in createDictationSession in src/features/dictation/session.ts handles every finished line, live or queued behind a hand-off. Voice Commands, scratch, Click by Name, and edits therefore behave the same wherever the line waited. A separate queued path lets a waiting line skip a gate or notice that a live line gets.

Governs: `src/features/dictation/session.ts`

### Queued lines go to the surviving editor when a navigating Command does not run

The outcome branch in applyFinishedLine in src/features/dictation/session.ts gives queued lines to the editor that is still here when the screen did not change, or to the clipboard path when none is. A target hidden behind the dialog that refused is still here, so the Session keeps listening and the refusal stays what is heard. Stopping at this point loses the queued lines and buries the refusal under a stop notice.

Governs: `src/features/dictation/session.ts`

### The hand-off notice lands after the stop notice so the reason is kept

onHandoffTimeout in src/features/dictation/session.ts sends queued lines through the orphan path with no surrounding text, stops the Session, and then notifies handoff_no_editor. The notice lands after the stop own notice so the live region keeps the reason. Notifying first lets the stop message replace the explanation the author needs.

Governs: `src/features/dictation/session.ts`

### start rechecks stop after the host starts because permission can settle late

start in createDictationSession in src/features/dictation/session.ts rechecks stopRequested and the enabled switch after host.start settles. Microphone permission and start can settle after the author turns Dictation off. Without the recheck the Session starts listening after being told to stop.

Governs: `src/features/dictation/session.ts`

### endRecording settles the Phrase Recording before releasing the host

endRecording in createDictationSession in src/features/dictation/session.ts settles the recording promise first so the field fills at once. It then releases the host once the recording own start has settled and resumes the paused Session. Awaiting the host release first delays the recorded phrase behind the whole teardown.

Governs: `src/features/dictation/session.ts`

### A failed host stop during recording teardown is left to the resume attempt

The catch in endRecording in src/features/dictation/session.ts swallows a host stop failure because the recording is over either way. A resume attempt reports its own failure if the Session cannot come back. Reporting the teardown failure instead would end the recording with an error the author did not cause.

Governs: `src/features/dictation/session.ts`

### Only one Phrase Recording starts, counted from the call

recordPhrase in createDictationSession in src/features/dictation/session.ts refuses a second recording from the moment the first is called, while it is still pausing the Session or listening. Counting from host ownership would let two fields race for the microphone during the pause. The claim therefore covers the pausing span.

Governs: `src/features/dictation/session.ts`

### A line being dictated flushes to its editor before a recording owns the host

recordPhrase in createDictationSession in src/features/dictation/session.ts stops the host before it claims the recording, and that stop flushes the line the author was dictating. The line lands in their editor like any finished line before the recording owns the host. Claiming first discards or misroutes the in-progress line.

Governs: `src/features/dictation/session.ts`

### A failed pre-recording host stop is left to the recording start to decide

The catch in recordPhrase in src/features/dictation/session.ts swallows a stop failure before a recording because the host is released or broken. The recording own load and start then decide whether recording can proceed. Failing the recording at the stop would refuse a phrase the host could still hear.

Governs: `src/features/dictation/session.ts`

### The previous target for scratch reset is the most recently focused still registered target

focus in createDictationSession in src/features/dictation/session.ts picks the previous target as the most recently focused one still registered, even when it already lost the caret. An unfocused field still drops its dictated history when another target takes focus. Reusing the active target lookup would skip that field and leave its scratch history pointing at the wrong editor.

Governs: `src/features/dictation/session.ts`

### Focus change resets the previous target dictated history

focus in createDictationSession in src/features/dictation/session.ts resets the previous target scratch history when a different target takes focus. Scratch history therefore never reaches into another editor. Leaving the history in place lets a later scratch delete text dictated into the earlier field.

Governs: `src/features/dictation/session.ts`

### Spoken Punctuation entry ids stay stable for stored settings

In src/features/dictation/spoken-punctuation.ts, SpokenPunctuationEntry.id is the stable key for stored switches, aliases, and conflict messages. Renaming an entry id orphans the author's stored switches and aliases for that entry and breaks conflict reporting that names entries by id.

Governs: `src/features/dictation/spoken-punctuation.ts`

### The punctuation flag separates capability-defaulted marks from layout phrases

In src/features/dictation/spoken-punctuation.ts, SpokenPunctuationEntry.punctuation marks entries whose default follows the Dictation Model capabilities, while layout phrases stay on in every language and model. Treating every entry alike either double-punctuates text a punctuating model already punctuates or turns layout phrases off where the model writes no marks.

Governs: `src/features/dictation/spoken-punctuation.ts`

### Alias refusal applies the escape word rule symmetrically

In src/features/dictation/spoken-punctuation.ts, findAliasRefusal refuses a new alias that starts with an escape word and also refuses an alias added to an escape entry when an existing phrase equals it or starts with it. Without the symmetric refusal a later load drops one of the two phrases and a phrase the author taught vanishes, and default phrases count because no longer alias starting with the escape word could ever be added.

Governs: `src/features/dictation/spoken-punctuation.ts`

### Escape entry aliases load before other entries regardless of storage order

In src/features/dictation/spoken-punctuation.ts, normalizeAliases processes the literal entry aliases before all other entries. That order makes an alias starting with an escape word refused no matter how storage orders entries, so a hand-ordered record cannot shadow the escape rule.

Governs: `src/features/dictation/spoken-punctuation.ts`

### Stored Spoken Punctuation aliases face the same refusal as new aliases

In src/features/dictation/spoken-punctuation.ts, normalizeAliases runs findAliasRefusal on stored aliases exactly as the settings UI runs it on a new alias. Refusing at load keeps a stale or hand-edited record from shadowing a phrase that the UI would never have accepted.

Governs: `src/features/dictation/spoken-punctuation.ts`

### Dictation line stats stay in memory instead of becoming Metrics events

In src/features/dictation/stats.ts, createLineStats keeps recent latency and interpreter timing in memory and reports the upper middle sample as the median. A Metrics event would sync these timing samples to the server, and averaging the two middle samples would report a median that never happened.

Governs: `src/features/dictation/stats.ts`

### ModelFile checksums store CRC32C as base64 of four big-endian bytes

In src/features/dictation/types.ts, ModelFile.checksum.value holds CRC32C (Castagnoli) encoded as base64 of the 4 big-endian checksum bytes. Download verification compares against that encoding, so a different byte order or encoding rejects intact model files or accepts corrupt ones.

Governs: `src/features/dictation/types.ts`

### ModelSpec id changes whenever its file set changes

In src/features/dictation/types.ts, ModelSpec.id is an identifier that changes whenever the model file set changes. Keeping the id stable across a changed file set lets a stale install pass completeness checks and load files that do not match the catalog entry.

Governs: `src/features/dictation/types.ts`

### RecognizerHost backends preserve event ordering around stop

In src/features/dictation/types.ts, the RecognizerHost contract requires partials to precede their final, a final never to change, stop() to resolve after the final for speech so far, and no events after stop() resolves. Both backends are conformance-tested against that ordering, and relaxing it lets the session insert text after the author stops or accept a changed final.

Governs: `src/features/dictation/types.ts`

### RecognizerHost load rejects corrupt model files with model_corrupt

In src/features/dictation/types.ts, RecognizerHost.load rejects with DictationError("model_corrupt") on bad files, reads the language for multilingual models, and ignores it for single-language models. Accepting bad files starts transcription on corrupt weights, and ignoring the language on a multilingual model transcribes in the wrong language.

Governs: `src/features/dictation/types.ts`

### ModelFiles listInstalled includes models outside the catalog so retired models can be removed

In src/features/dictation/types.ts, ModelFiles.listInstalled returns the ids of every model complete on this device, catalog or not. Filtering those ids to the catalog leaves a retired model file with no removal path, because Settings removal lists come from installed ids the catalog no longer offers.

Governs: `src/features/dictation/types.ts`

### Phrase Recording Escape handling runs in the capture phase on window

In src/features/dictation/usePhraseRecording.ts, usePhraseRecording registers its Escape cancel handler in the capture phase on window while a recording runs. Capture runs ahead of dialog and edit form key handlers, so Escape cancels the recording first instead of closing the dialog or the form behind it.

Governs: `src/features/dictation/usePhraseRecording.ts`

### Default Voice Command vocabulary mirrors documented vendor phrases

In src/features/dictation/voice-commands.ts, VOICE_VOCABULARY checks its default phrases against vendor pages that document a phrase, including Microsoft voice access and Google Docs, and rests nothing on Apple because Apple publishes no formatting command list. Departing from the documented vendor phrases makes Voice Commands differ from the phrases authors already know from those tools.

Governs: `src/features/dictation/voice-commands.ts`

### English articles the and a are not Voice Command fillers

In src/features/dictation/voice-commands.ts, VOICE_VOCABULARY en fillers contain to and in only, excluding the and a. Adding either article as a filler turned short prose sentences such as Use the code, Center the text and Stop the list into Voice Commands.

Governs: `src/features/dictation/voice-commands.ts`

### The heard form tap stands for the tab key in Voice Commands

In src/features/dictation/voice-commands.ts, the Spanish heard forms map tap to tab because both Dictation Models write pulsar tab as pulsar tap in the conformance recordings. Removing the mapping makes the press Tab Voice Command unreachable in Spanish when the model writes tap.

Governs: `src/features/dictation/voice-commands.ts`

### Heard forms rewrite longest first so longer phrases win

In src/features/dictation/voice-commands.ts, heardForms sorts a language forms by descending word count so a longer heard form such as su rayada rewrites before any shorter overlapping form. Shortest-first rewriting consumes the words a longer form needs and the line then matches no default phrase.

Governs: `src/features/dictation/voice-commands.ts`

### Voice outcomes carry fixed announcement and counting rules

In src/features/dictation/voice-commands.ts, VoiceOutcome defines empty as an action with nothing to do that the live region announces and stats do not count, refused as bold that on edited dictated text, and unavailable as a field that cannot run the Command that the live region announces and stats count. Collapsing these outcomes miscounts Dictation stats and announces the wrong reason to the author.

Governs: `src/features/dictation/voice-commands.ts`

### Default Voice Command phrases cache grouped by language for the Shortcut Editor

In src/features/dictation/voice-commands.ts, defaultPhrasesCache stores phrases grouped by Command and filled one language at a time for voiceCommandPhrases consumers. The Shortcut Editor asks per row, so walking every Command on each call makes a render O(rows x Commands).

Governs: `src/features/dictation/voice-commands.ts`

### Voice phrase caches clear when the Command registry changes

In src/features/dictation/voice-commands.ts, the registry change handler clears wholeLineCache and defaultPhrasesCache because a Plugin Command label changes with its registration. Serving the cache across a registration change returns the previous declaration phrases for a Command whose labels just changed.

Governs: `src/features/dictation/voice-commands.ts`

### Voice Command targets match longest first so longer targets win

In src/features/dictation/voice-commands.ts, buildTable sorts targets by descending word count so lista numerada wins over lista. Shortest-first order matches the shorter target and runs the wrong Command for a longer spoken target.

Governs: `src/features/dictation/voice-commands.ts`

### Custom Voice Command normalization drops unusable entries but keeps an explicit empty list

normalizeCustomVoiceCommands in src/features/dictation/voice-commands.ts drops unknown Commands, unknown languages, and phrases under MIN_VOICE_PHRASE_WORDS before any line is matched, and keeps an explicit empty list per language because the author removed every phrase. Storage and a Shortcut File can hold stale ids and single-word phrases; an unknown id would look configured but never match, and a one-word phrase would fire on ordinary prose. Commands that take no Voice Commands no longer exist under ADR 0016, which makes every Command voice eligible, so only a stale file can name one.

Governs: `src/features/dictation/voice-commands.ts`

### The numbered Click by Name proof uses one because the English Fast model mishears two and three

e2e/specs/voice-click-by-name-duplicates.spec.ts proves the numbered Click by Name press with "Click one." The English Fast model hears "two" as "to" and "three" as "free" in the E2E text to speech, as scripts/dictation-conformance/README.md records, so a proof on those numbers would measure the transcriber rather than Click by Name. The spec adds no heard form for them (#324) because a heard form waits for the author's own recordings to show the same mishearing on more than one clip or model.

Governs: `e2e/specs/voice-click-by-name-duplicates.spec.ts`, `scripts/dictation-conformance/README.md`

### The recommended Dictation Model is catalog data, not list order

`recommendedFor` in `src/features/dictation/catalog.json` names the Dictation Languages a model is recommended for, and `validateCatalog` allows one per language and platform. The Settings tag and the capabilities assumed while no model is installed read it through `isRecommendedFor`. Inferring it from the first row would change the tag and the Spoken Punctuation defaults whenever the list is reordered.

Governs: `src/features/dictation/catalog.ts`, `src/features/dictation/catalog.json`, `src/features/dictation/spoken-punctuation.ts`

### An install stores the model already in use so a new one never takes over

`install` in `src/features/dictation/runtime.ts` stores, per language, what `pickModel` answered before the download, or the new model when nothing was installed. An author with no stored choice was using the first installed model in catalog order, so a recommended model listed first would replace it silently (#1553).

Governs: `src/features/dictation/runtime.ts`

### TinyASR buffers audio in accept and recognizes in poll

Both TinyASR adapters keep samples in `accept` and push them in pieces of at most 1,600 in `poll` and `finish`. A TinyASR push returns events at once, while the engine contract hands events out only from `poll` and `finish`. Small pieces keep the latency stamp of each line true when audio has queued up.

Governs: `src-tauri/src/dictation/engine/tinyasr.rs`, `src/lib/platform/web/dictation/tinyasr-engine.ts`

### TinyASR drops Replace, end of utterance and context

Paragraph grouping (`tinypar`) is off, so `Replace` events are ignored, and `setContext` does nothing. A finished line has already reached the Dictation Command Interpreter and the Chapter, and rewriting it would undo the author's text. Context biasing was measured and discarded in `docs/research/dictation-context-biasing.md` (#1553).

Governs: `src-tauri/src/dictation/engine/tinyasr.rs`, `src/lib/platform/web/dictation/tinyasr-engine.ts`

### LiveSession owns the models its TinyASR session borrows

`Session` borrows `Models` and holds raw pointers, so it is neither `'static` nor `Send`. `LiveSession` keeps an `Arc<Models>` beside it, declared after the session so it drops last; the `Arc` never moves the models, so the borrow stays valid. `unsafe impl Send` holds because the engine moves to the dictation thread whole and only that thread calls it. Sharing a session between threads, or reordering the fields, breaks this.

Governs: `src-tauri/src/dictation/engine/tinyasr.rs` symbol `LiveSession`

### TinyASR model files stay gzipped on disk and are unpacked at load

The catalog checksum and size are those of the published `.gz` files, so the installed copy verifies like every other model and takes 34 MB. Both adapters unpack in memory at load, and a file that does not unpack is `model_corrupt`.

Governs: `src-tauri/src/dictation/engine/tinyasr.rs`, `src/lib/platform/web/dictation/tinyasr-engine.ts`

### The web worker delivers queued audio before it stops

On `stop`, `src/lib/platform/web/dictation/worker.ts` waits one timer turn before it clears `running`. Audio posted by the capture worklet arrives on another port, and messages already queued there would otherwise reach a stopped pipeline and be dropped, losing the last words the author said.

Governs: `src/lib/platform/web/dictation/worker.ts`
