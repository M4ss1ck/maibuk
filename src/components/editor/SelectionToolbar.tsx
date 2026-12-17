import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { NodeSelection } from "@tiptap/pm/state";
import { FocusScope, useFocusManager, type FocusManager } from "react-aria";
import { useToolbar } from "react-aria/useToolbar";
import { useTranslation } from "react-i18next";
import { useModalStore } from "@/components/ui/modal-store";
import { FormattingButtons } from "@/components/editor/FormattingButtons";
import { PluginSelectionMenu } from "@/components/plugins/PluginSelectionMenu";
import { readDomSelection } from "@/components/editor/extensions/DomSelectionSync";
import { setSelectionKept } from "@/components/editor/extensions/SelectionKept";
import { liveSelectionToolbarIds } from "@/features/settings/toolbar-config";
import { useSettingsStore } from "@/features/settings/store";
import { useToolbarRegistryRevision } from "@/hooks/useToolbarRegistryRevision";
import { useShortcuts } from "@/lib/shortcuts";

interface SelectionToolbarProps {
  editor: Editor;
  onLinkClick: () => void;
}

interface Position {
  top: number;
  left: number;
  maxWidth: number;
}

export function textFieldOf(
  target: EventTarget | null
): HTMLInputElement | HTMLTextAreaElement | null {
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return target;
  return null;
}

function FocusManagerBridge({ managerRef }: { managerRef: RefObject<FocusManager | null> }) {
  managerRef.current = useFocusManager() ?? null;
  return null;
}

interface SelectionToolbarKeyboardOptions {
  editor: Editor;
  toolbarRef: RefObject<HTMLDivElement | null>;
  enabled: boolean;
  onFocusChange?: (focused: boolean) => void;
  onLeave?: () => void;
}

export function useSelectionToolbarKeyboard({
  editor,
  toolbarRef,
  enabled,
  onFocusChange,
  onLeave,
}: SelectionToolbarKeyboardOptions) {
  const focusManagerRef = useRef<FocusManager | null>(null);
  const clearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fieldPressRef = useRef(false);
  const [fieldFocused, setFieldFocused] = useState(false);
  const [visualView, setVisualView] = useState<{ top: number; bottom: number } | null>(null);
  const onFocusChangeRef = useRef(onFocusChange);
  onFocusChangeRef.current = onFocusChange;
  const onLeaveRef = useRef(onLeave);
  onLeaveRef.current = onLeave;

  const toolbarHasFocus = useCallback(
    () => toolbarRef.current?.contains(document.activeElement) === true,
    [toolbarRef]
  );

  const focusFirstControl = useCallback(() => {
    fieldPressRef.current = false;
    if (!editor.isDestroyed) readDomSelection(editor.view);
    focusManagerRef.current?.focusFirst();
  }, [editor]);

  useShortcuts([
    {
      id: "editor.focusSelectionToolbar",
      enabled,
      allowInInput: true,
      onTrigger: focusFirstControl,
    },
  ]);

  const clearKept = useCallback(() => {
    if (useModalStore.getState().openCount > 0) return;
    setSelectionKept(editor, false);
  }, [editor]);

  useEffect(() => {
    return () => {
      if (clearTimerRef.current !== null) {
        clearTimeout(clearTimerRef.current);
        clearTimerRef.current = null;
      }
      clearKept();
    };
  }, [editor, clearKept]);

  const shouldFocusEditor = useCallback(
    () => fieldPressRef.current || !toolbarHasFocus(),
    [toolbarHasFocus]
  );

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!fieldFocused || !viewport) {
      setVisualView(null);
      return;
    }
    const update = () =>
      setVisualView({ top: viewport.offsetTop, bottom: viewport.offsetTop + viewport.height });
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, [fieldFocused]);

  const holdInView = useCallback(
    (top: number) => {
      if (!visualView) return top;
      const height = toolbarRef.current?.offsetHeight ?? 0;
      return Math.max(visualView.top + 8, Math.min(top, visualView.bottom - height - 8));
    },
    [visualView, toolbarRef]
  );

  const containerProps = {
    onFocus: (event: ReactFocusEvent<HTMLElement>) => {
      if (clearTimerRef.current !== null) {
        clearTimeout(clearTimerRef.current);
        clearTimerRef.current = null;
      }
      setSelectionKept(editor, true);
      setFieldFocused(
        event.currentTarget.contains(event.target) && textFieldOf(event.target) !== null
      );
      onFocusChangeRef.current?.(true);
    },
    onBlur: (event: ReactFocusEvent<HTMLElement>) => {
      const next = event.relatedTarget;
      if (
        !(next instanceof Element) ||
        (!event.currentTarget.contains(next) &&
          !next.closest('[role="listbox"]') &&
          !editor.view.dom.contains(next))
      ) {
        onLeaveRef.current?.();
      }
      clearTimerRef.current = setTimeout(() => {
        clearTimerRef.current = null;
        const active = document.activeElement;
        if (
          toolbarRef.current?.contains(active) ||
          (active instanceof Element && active.closest('[role="listbox"]'))
        ) {
          return;
        }
        fieldPressRef.current = false;
        setFieldFocused(false);
        clearKept();
        onFocusChangeRef.current?.(false);
      }, 0);
    },
    onPointerDownCapture: (event: ReactPointerEvent<HTMLElement>) => {
      const target = event.target as Element | null;
      const inside = event.currentTarget.contains(target);
      if (!inside && !target?.closest('[role="listbox"]')) return;
      if (target?.closest('input, textarea, [role="listbox"], [aria-haspopup="listbox"]')) {
        fieldPressRef.current = true;
        onFocusChangeRef.current?.(true);
      }
    },
    onPointerCancelCapture: () => {
      if (!fieldPressRef.current || toolbarHasFocus()) return;
      fieldPressRef.current = false;
      onFocusChangeRef.current?.(false);
    },
    onKeyDownCapture: (event: ReactKeyboardEvent<HTMLElement>) => {
      if (!event.currentTarget.contains(event.target as Node)) return;
      const field = textFieldOf(event.target);
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        const forward = event.key === "ArrowRight";
        if (field) {
          const start = field.selectionStart ?? 0;
          const end = field.selectionEnd ?? start;
          const atEdge = forward ? end === field.value.length : start === 0;
          const modified = event.shiftKey || event.ctrlKey || event.altKey || event.metaKey;
          if (modified || start !== end || !atEdge) return;
        }
        event.preventDefault();
        event.stopPropagation();
        fieldPressRef.current = false;
        const before = document.activeElement;
        if (forward) focusManagerRef.current?.focusNext({ tabbable: true });
        else focusManagerRef.current?.focusPrevious({ tabbable: true });
        if (document.activeElement !== before) {
          const landed = textFieldOf(document.activeElement);
          if (landed) {
            const position = forward ? landed.value.length : 0;
            landed.setSelectionRange(position, position);
          }
        }
        return;
      }
      if (event.key === "Home" || event.key === "End") {
        if (field) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === "Home") focusManagerRef.current?.focusFirst({ tabbable: true });
        else focusManagerRef.current?.focusLast({ tabbable: true });
        return;
      }
      if (event.key !== "Escape") return;
      if (field?.getAttribute("aria-expanded") === "true") return;
      event.preventDefault();
      event.stopPropagation();
      editor.commands.focus();
    },
    onMouseDown: (event: ReactMouseEvent<HTMLElement>) => {
      if (!event.currentTarget.contains(event.target as Node)) return;
      if (textFieldOf(event.target)) return;
      event.preventDefault();
    },
  };

  return {
    containerProps,
    fieldPressRef,
    focusManagerRef,
    shouldFocusEditor,
    toolbarHasFocus,
    holdInView,
  };
}

interface SelectionToolbarControlsProps {
  toolbarRef: RefObject<HTMLDivElement | null>;
  focusManagerRef: RefObject<FocusManager | null>;
  fieldPressRef: RefObject<boolean>;
  ariaLabel: string;
  className?: string;
  children: ReactNode;
}

export function SelectionToolbarControls({
  toolbarRef,
  focusManagerRef,
  fieldPressRef,
  ariaLabel,
  className,
  children,
}: SelectionToolbarControlsProps) {
  const { toolbarProps } = useToolbar(
    { orientation: "horizontal", "aria-label": ariaLabel },
    toolbarRef
  );
  return (
    <div
      ref={toolbarRef}
      {...toolbarProps}
      className={className}
      onKeyDownCapture={(event) => {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") return;
        toolbarProps.onKeyDownCapture?.(event);
      }}
      onFocusCapture={(event) => {
        if (fieldPressRef.current) return;
        toolbarProps.onFocusCapture?.(event);
      }}
    >
      <FocusScope>
        <FocusManagerBridge managerRef={focusManagerRef} />
        {children}
      </FocusScope>
    </div>
  );
}

export function SelectionToolbar({ editor, onLinkClick }: SelectionToolbarProps) {
  const { t } = useTranslation();
  const [position, setPosition] = useState<Position | null>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);

  const editorState = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      hasSelection: !e.state.selection.empty && !(e.state.selection instanceof NodeSelection),
      isFocused: e.isFocused,
      selectionFrom: e.state.selection.from,
      selectionTo: e.state.selection.to,
    }),
  });

  const isAnyModalOpen = useModalStore((s) => s.openCount > 0);
  const toolbarConfig = useSettingsStore((state) => state.toolbarConfig);
  useToolbarRegistryRevision();
  const hasFloatingGroups = liveSelectionToolbarIds(toolbarConfig).length > 0;

  const isVisible =
    editorState.hasSelection && position !== null && !isAnyModalOpen && hasFloatingGroups;

  const {
    containerProps,
    fieldPressRef,
    focusManagerRef,
    shouldFocusEditor,
    toolbarHasFocus,
    holdInView,
  } = useSelectionToolbarKeyboard({
    editor,
    toolbarRef,
    enabled: isVisible && editorState.isFocused,
  });

  const updatePosition = useCallback(() => {
    if (!editor || editor.state.selection.empty) {
      setPosition(null);
      return;
    }

    const containerRect = editor.view.dom.closest(".overflow-auto")?.getBoundingClientRect();
    if (!containerRect) {
      setPosition(null);
      return;
    }

    if (toolbarHasFocus()) return;

    const { from, to } = editor.state.selection;
    const start = editor.view.coordsAtPos(from);
    const end = editor.view.coordsAtPos(to);

    const maxWidth = Math.max(160, containerRect.width - 16);
    const bubbleTop = start.top - 48;

    if (bubbleTop < containerRect.top || start.top > containerRect.bottom) {
      setPosition(null);
      return;
    }

    const toolbarWidth = Math.min(toolbarRef.current?.offsetWidth || maxWidth, maxWidth);
    const centerX = (start.left + end.left) / 2;
    const left = Math.max(
      containerRect.left + 8,
      Math.min(centerX - toolbarWidth / 2, containerRect.right - toolbarWidth - 8)
    );

    setPosition({
      top: bubbleTop,
      left,
      maxWidth,
    });
  }, [editor, toolbarHasFocus]);

  useEffect(() => {
    const scrollContainer = editor?.view.dom.closest(".overflow-auto");
    if (!scrollContainer) return;

    scrollContainer.addEventListener("scroll", updatePosition, { passive: true });
    return () => scrollContainer.removeEventListener("scroll", updatePosition);
  }, [editor, updatePosition]);

  useEffect(() => {
    window.addEventListener("resize", updatePosition);
    return () => window.removeEventListener("resize", updatePosition);
  }, [updatePosition]);

  useLayoutEffect(() => {
    if (!editorState.hasSelection || !hasFloatingGroups || isAnyModalOpen) {
      setPosition(null);
      return;
    }
    updatePosition();
  }, [
    editorState.hasSelection,
    editorState.selectionFrom,
    editorState.selectionTo,
    hasFloatingGroups,
    isAnyModalOpen,
    isVisible,
    updatePosition,
  ]);

  if (!isVisible) {
    return null;
  }

  return (
    <div
      className="fixed z-50 selection-toolbar-enter"
      style={{
        top: `${holdInView(position.top)}px`,
        left: `${position.left}px`,
        maxWidth: `${position.maxWidth}px`,
      }}
      {...containerProps}
    >
      <SelectionToolbarControls
        toolbarRef={toolbarRef}
        focusManagerRef={focusManagerRef}
        fieldPressRef={fieldPressRef}
        ariaLabel={t("editor.selectionToolbar")}
        className="flex items-center gap-0.5 overflow-x-auto px-1.5 py-1 bg-card border border-border rounded-lg shadow-lg"
      >
        <FormattingButtons
          editor={editor}
          onLinkClick={onLinkClick}
          shouldFocusEditor={shouldFocusEditor}
        />
        <PluginSelectionMenu />
      </SelectionToolbarControls>
    </div>
  );
}
