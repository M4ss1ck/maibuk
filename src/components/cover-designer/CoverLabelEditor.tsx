import { useLayoutEffect, useRef, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { docToScreen, type StageView } from "@/features/covers/editor/stage-view";
import {
  browserCoverMeasure,
  coverFontFallback,
  coverLabelLayout,
} from "@/features/covers/scene/svg";
import type { CoverLabel } from "@/features/covers/scene/v2";

export interface CoverLabelEditorProps {
  label: CoverLabel;
  draft: string;
  view: StageView;
  onChange: (text: string) => void;
  onFinish: (restoreFocus?: boolean) => void;
}

/**
 * The in-place textarea over one edited Cover Label. It shares the Label's
 * font, turn and laid-out box in screen px; the stage keeps the history and
 * selection decisions, this overlay only owns the caret.
 */
export function CoverLabelEditor({
  label,
  draft,
  view,
  onChange,
  onFinish,
}: CoverLabelEditorProps) {
  const { t } = useTranslation();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const layout = coverLabelLayout({ ...label, text: draft }, browserCoverMeasure(label));
  const topLeft = docToScreen(view, [label.x, label.y]);
  // An empty auto Label keeps its stored box so there is room to start typing;
  // afterwards an auto box follows the text and a fixed one keeps its width.
  const width = (label.sizing === "fixed" || draft === "" ? label.width : layout.width) * view.zoom;
  // The stored box is one Fabric cap tall; the textarea needs a full line box
  // per line so the last line's descenders are not clipped while typing.
  const height =
    Math.max(layout.height, layout.lines.length * label.lineHeight * label.size) * view.zoom;

  // Focus and caret go together, so the first keystroke lands in the overlay.
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (textarea === null) return;
    textarea.focus();
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  }, []);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      onFinish(true);
    }
  };

  return (
    <textarea
      ref={textareaRef}
      data-testid="cover-label-editor"
      data-cover-label-editor=""
      aria-label={t("cover.svg.labelText")}
      className="absolute z-10 m-0 resize-none overflow-hidden border-0 bg-transparent p-0 outline-none"
      value={draft}
      onChange={(event) => onChange(event.target.value)}
      onBlur={() => onFinish()}
      onKeyDown={onKeyDown}
      style={{
        left: topLeft[0],
        top: topLeft[1],
        width: width + 2,
        height: height + 2,
        fontFamily: `"${label.font}", ${coverFontFallback(label.font)}`,
        fontSize: label.size * view.zoom,
        fontWeight: label.weight,
        fontStyle: label.italic ? "italic" : "normal",
        letterSpacing: label.letterSpacing * view.zoom,
        textAlign: label.align,
        lineHeight: label.lineHeight,
        color: label.fill.type === "solid" ? label.fill.color : "currentColor",
        whiteSpace: label.sizing === "auto" ? "pre" : "pre-wrap",
        transform: label.rotation === 0 ? undefined : `rotate(${label.rotation}deg)`,
        transformOrigin: "center",
      }}
    />
  );
}
