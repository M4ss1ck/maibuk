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
