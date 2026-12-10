import { useEffect, useMemo, type RefObject } from "react";
import { useOverlay, usePreventScroll } from "react-aria";
import { hideOutsidePortal } from "@/lib/hide-outside";
import { isIOS } from "@/lib/platform/detect";

interface DialogOverlayOptions {
  isOpen: boolean;
  onClose: () => void;
  ref: RefObject<HTMLElement | null>;
  isDismissable?: boolean;
  isKeyboardDismissDisabled?: boolean;
}

function pageCanMove() {
  const { scrollHeight, clientHeight, scrollWidth, clientWidth } = document.documentElement;
  return isIOS() || scrollHeight > clientHeight || scrollWidth > clientWidth;
}

export function useDialogOverlay({
  isOpen,
  onClose,
  ref,
  isDismissable = true,
  isKeyboardDismissDisabled = false,
}: DialogOverlayOptions) {
  const { overlayProps, underlayProps } = useOverlay(
    { isOpen, onClose, isDismissable, isKeyboardDismissDisabled },
    ref
  );
  const locksScroll = useMemo(() => isOpen && pageCanMove(), [isOpen]);
  usePreventScroll({ isDisabled: !locksScroll });

  useEffect(() => {
    if (!isOpen || !ref.current) return;
    return hideOutsidePortal(ref.current);
  }, [isOpen, ref]);

  return { overlayProps, underlayProps };
}
