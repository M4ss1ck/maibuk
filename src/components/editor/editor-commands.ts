import type { Editor } from "@tiptap/core";
import type { CommandId } from "@/lib/shortcut-registry";
import { dictationHub } from "@/features/dictation/hub";
import type { VoiceCommandRun, VoiceOutcome } from "@/features/dictation/voice-commands";

type EditorCommand = (editor: Editor, commands?: LooseCommands) => boolean;

type LooseCommands = Record<string, ((...args: unknown[]) => boolean) | undefined>;

function run(name: string, ...args: unknown[]): EditorCommand {
  return (editor, commands) => {
    const command = (commands ?? (editor.commands as unknown as LooseCommands))[name];
    return command ? command(...args) : false;
  };
}

function indent(direction: "increase" | "decrease"): EditorCommand {
  return (editor, commands) => {
    if (editor.isActive("listItem")) {
      const loose = commands ?? (editor.commands as unknown as LooseCommands);
      if (direction === "increase") {
        const sink = loose.sinkListItem;
        return sink ? sink("listItem") : false;
      }
      const lift = loose.liftListItem;
      return lift ? lift("listItem") : false;
    }
    return run(direction === "increase" ? "increaseIndent" : "decreaseIndent")(editor, commands);
  };
}

export const EDITOR_COMMANDS: Partial<Record<CommandId, EditorCommand>> = {
  "editor.bold": run("toggleBold"),
  "editor.italic": run("toggleItalic"),
  "editor.underline": run("toggleUnderline"),
  "editor.strikethrough": run("toggleStrike"),
  "editor.highlight": run("toggleHighlight"),
  "editor.subscript": run("toggleSubscript"),
  "editor.superscript": run("toggleSuperscript"),
  "editor.code": run("toggleCode"),
  "editor.codeBlock": run("toggleCodeBlock"),
  "editor.heading1": run("toggleHeading", { level: 1 }),
  "editor.heading2": run("toggleHeading", { level: 2 }),
  "editor.heading3": run("toggleHeading", { level: 3 }),
  "editor.bulletList": run("toggleBulletList"),
  "editor.numberedList": run("toggleOrderedList"),
  "editor.taskList": run("toggleTaskList"),
  "editor.moveCheckedToTop": run("moveCheckedToTop"),
  "editor.moveCheckedToBottom": run("moveCheckedToBottom"),
  "editor.quote": run("toggleBlockquote"),
  "editor.alignLeft": run("setTextAlign", "left"),
  "editor.alignCenter": run("setTextAlign", "center"),
  "editor.alignRight": run("setTextAlign", "right"),
  "editor.alignJustify": run("setTextAlign", "justify"),
  "editor.toggleHeadingCollapse": run("toggleHeadingCollapse"),
  "editor.increaseIndent": indent("increase"),
  "editor.decreaseIndent": indent("decrease"),
  "common.undo": run("undo"),
  "common.redo": run("redo"),
  "dictation.stop": () => {
    if (!dictationHub.isListening()) return false;
    dictationHub.stop();
    return true;
  },
};

export const VOICE_MARKS: Partial<Record<CommandId, string>> = {
  "editor.bold": "bold",
  "editor.italic": "italic",
  "editor.underline": "underline",
  "editor.strikethrough": "strike",
  "editor.code": "code",
};

type VoiceRunners = { on: EditorCommand; off?: EditorCommand };

function listRunner(kind: "bulletList" | "orderedList", mode: "start" | "end"): EditorCommand {
  return (editor) => {
    const active = editor.isActive(kind);
    if (mode === "start" ? active : !active) return true;
    return kind === "bulletList"
      ? editor.commands.toggleBulletList()
      : editor.commands.toggleOrderedList();
  };
}

const endActiveList: EditorCommand = (editor) => {
  if (editor.isActive("bulletList")) return editor.commands.toggleBulletList();
  if (editor.isActive("orderedList")) return editor.commands.toggleOrderedList();
  return true;
};

function setBlock(command: EditorCommand, active: (editor: Editor) => boolean): EditorCommand {
  return (editor) => (active(editor) ? true : command(editor));
}

export const VOICE_RUNNERS: Partial<Record<CommandId, VoiceRunners>> = {
  "editor.bold": { on: run("setBold"), off: run("unsetBold") },
  "editor.italic": { on: run("setItalic"), off: run("unsetItalic") },
  "editor.underline": { on: run("setUnderline"), off: run("unsetUnderline") },
  "editor.strikethrough": { on: run("setStrike"), off: run("unsetStrike") },
  "editor.code": { on: run("setCode"), off: run("unsetCode") },
  "editor.bulletList": {
    on: listRunner("bulletList", "start"),
    off: endActiveList,
  },
  "editor.numberedList": {
    on: listRunner("orderedList", "start"),
    off: listRunner("orderedList", "end"),
  },
  "editor.heading1": {
    on: setBlock(run("setHeading", { level: 1 }), (editor) =>
      editor.isActive("heading", { level: 1 })
    ),
  },
  "editor.heading2": {
    on: setBlock(run("setHeading", { level: 2 }), (editor) =>
      editor.isActive("heading", { level: 2 })
    ),
  },
  "editor.heading3": {
    on: setBlock(run("setHeading", { level: 3 }), (editor) =>
      editor.isActive("heading", { level: 3 })
    ),
  },
  "editor.quote": {
    on: setBlock(run("setBlockquote"), (editor) => editor.isActive("blockquote")),
  },
};

export function canRunEditorCommand(editor: Editor, id: CommandId): boolean {
  if (id === "dictation.stop") return dictationHub.isListening();
  const runner = EDITOR_COMMANDS[id];
  if (!runner) return false;
  return runner(editor, editor.can() as unknown as LooseCommands);
}

export function runEditorCommand(editor: Editor, id: CommandId): boolean {
  const runner = EDITOR_COMMANDS[id];
  if (!runner) return false;
  return runner(editor);
}

export function runVoiceCommand(editor: Editor, run: VoiceCommandRun): VoiceOutcome {
  const runners = VOICE_RUNNERS[run.id];
  if (runners) {
    const command = run.polarity === "off" ? (runners.off ?? runners.on) : runners.on;
    return command(editor) ? "ran" : "ignored";
  }
  const command = EDITOR_COMMANDS[run.id];
  if (!command) return "ignored";
  const ran = command(editor);
  if (!ran && (run.id === "common.undo" || run.id === "common.redo")) return "empty";
  return ran ? "ran" : "ignored";
}
