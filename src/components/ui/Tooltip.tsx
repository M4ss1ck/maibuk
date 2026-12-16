import {
  FloatingArrow,
  FloatingDelayGroup,
  FloatingPortal,
  arrow,
  autoUpdate,
  flip,
  offset,
  shift,
  useDelayGroup,
  useDismiss,
  useFloating,
  useFocus,
  useHover,
  useInteractions,
  useMergeRefs,
  useRole,
  useTransitionStyles,
} from "@floating-ui/react";
import { cloneElement, useRef, useState, type ReactElement, type ReactNode, type Ref } from "react";

import { KeyboardShortcut } from "@/components/ui/KeyboardShortcut";
import { lowlight } from "@/lib/lowlight";
import { prefersReducedMotion } from "@/lib/motion";
import { IS_ANDROID } from "@/lib/platform";
import { isMac } from "@/lib/platform/detect";
import { useCommandHint } from "@/lib/command-keys";
import { toAriaKeyShortcuts } from "@/lib/shortcut-keys";
import type { CommandId } from "@/lib/shortcut-registry";

export const TOOLTIP_OPEN_DELAY = 500;

export const TOOLTIP_Z_INDEX = 100001;

type HastNode = ReturnType<typeof lowlight.highlight>["children"][number];

function renderHastNodes(nodes: HastNode[]): ReactNode[] {
  return nodes.map((node, index) => {
    if (node.type === "text") return node.value;
    if (node.type === "element") {
      const className = Array.isArray(node.properties?.className)
        ? node.properties.className.join(" ")
        : undefined;
      return (
        <span key={index} className={className}>
          {renderHastNodes(node.children as HastNode[])}
        </span>
      );
    }
    return null;
  });
}

type TooltipProps = {
  content: ReactNode;
  markdown?: string | string[];
  side?: "top" | "bottom" | "left" | "right";
  disabled?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  interactive?: boolean;
  children: ReactElement;
} & ({ shortcut?: CommandId; keys?: never } | { shortcut?: never; keys?: string[] });

interface TooltipGroupProps {
  children: ReactNode;
}

export function TooltipGroup({ children }: TooltipGroupProps) {
  return (
    <FloatingDelayGroup delay={{ open: TOOLTIP_OPEN_DELAY, close: 100 }}>
      {children}
    </FloatingDelayGroup>
  );
}

export function Tooltip({
  content,
  shortcut,
  keys,
  markdown,
  side = "top",
  disabled = false,
  open: controlledOpen,
  onOpenChange,
  interactive = true,
  children,
}: TooltipProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) setUncontrolledOpen(next);
    onOpenChange?.(next);
  };
  const arrowRef = useRef<SVGSVGElement>(null);
  const reducedMotion = prefersReducedMotion();
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: side,
    whileElementsMounted: autoUpdate,
    middleware: [offset(8), flip(), shift({ padding: 4 }), arrow({ element: arrowRef })],
  });
  const { delay: groupDelay } = useDelayGroup(context);
  const hover = useHover(context, {
    enabled: interactive,
    mouseOnly: true,
    delay: groupDelay === 0 ? { open: TOOLTIP_OPEN_DELAY, close: 0 } : groupDelay,
  });
  const focus = useFocus(context, { enabled: interactive, visibleOnly: false });
  const dismiss = useDismiss(context, { referencePress: true });
  const role = useRole(context, { role: "tooltip" });
  const { getReferenceProps, getFloatingProps } = useInteractions([hover, focus, dismiss, role]);
  const childRef = (children.props as { ref?: Ref<HTMLElement> }).ref;
  const mergedRef = useMergeRefs([refs.setReference, childRef]);
  const { isMounted, styles: transitionStyles } = useTransitionStyles(context, {
    duration: reducedMotion ? 0 : 120,
    initial: { opacity: 0, transform: "translateY(2px)" },
    open: { opacity: 1, transform: "translateY(0)" },
  });
  const hint = useCommandHint(IS_ANDROID ? undefined : shortcut);
  const formattedShortcut = hint
    ? hint.formatted
    : keys && !IS_ANDROID
      ? { groups: keys.map((k) => [k]), isSequence: false }
      : null;

  const markdownHints = typeof markdown === "string" ? [markdown] : (markdown ?? []);

  if (disabled) return children;

  return (
    <>
      {cloneElement(
        children,
        getReferenceProps({
          ...(children.props as Record<string, unknown>),
          ref: mergedRef,
          ...(hint
            ? { "aria-keyshortcuts": toAriaKeyShortcuts(hint.shortcut, isMac()) ?? undefined }
            : {}),
        })
      )}
      {isMounted && (
        <FloatingPortal>
          <div
            ref={refs.setFloating}
            style={{ ...floatingStyles, zIndex: TOOLTIP_Z_INDEX }}
            {...getFloatingProps()}
          >
            <div
              className="flex max-w-xs flex-col items-start gap-1 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs text-foreground shadow-lg"
              style={transitionStyles}
            >
              <div data-testid="tooltip-primary-row" className="flex items-center gap-2">
                <span>{content}</span>
                {formattedShortcut && <KeyboardShortcut shortcut={formattedShortcut} />}
              </div>
              {markdownHints.length > 0 && (
                <div
                  data-testid="tooltip-markdown-row"
                  className="flex flex-wrap gap-4 mt-2 text-muted-foreground"
                >
                  {markdownHints.map((hint) => (
                    <code
                      key={hint}
                      className="markdown-hint whitespace-nowrap font-mono leading-none"
                    >
                      {renderHastNodes(lowlight.highlight("markdown", hint).children)}
                    </code>
                  ))}
                </div>
              )}
              <FloatingArrow
                ref={arrowRef}
                context={context}
                width={10}
                height={5}
                strokeWidth={1}
                fill="var(--color-card)"
                stroke="var(--color-border)"
              />
            </div>
          </div>
        </FloatingPortal>
      )}
    </>
  );
}
