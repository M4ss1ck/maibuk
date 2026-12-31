import { useCallback, useEffect } from "react";
import { stepGalleryLayout, type GalleryId, type GalleryLayout } from "@/features/gallery";
import { useModalStore } from "@/components/ui/modal-store";
import { useSettingsStore } from "@/features/settings/store";
import { useShortcuts } from "@/lib/shortcuts";

const WHEEL_STEP_DISTANCE = 60;
const WHEEL_IDLE_MS = 200;
const GESTURE_OUT_SCALE = 0.85;
const GESTURE_IN_SCALE = 1.15;

function gestureScale(event: Event): number | null {
  return "scale" in event && typeof event.scale === "number" ? event.scale : null;
}

function isOverlayOpen(): boolean {
  if (useModalStore.getState().modalIds.length > 0) return true;
  const focused = document.activeElement;
  return focused?.closest('[role="menu"], [role="listbox"], [role="dialog"]') != null;
}

export function useGalleryLayout(
  gallery: GalleryId,
  enabled: boolean
): { layout: GalleryLayout; setLayout: (layout: GalleryLayout) => void } {
  const layout = useSettingsStore((state) => state.galleryLayouts[gallery]);
  const setGalleryLayout = useSettingsStore((state) => state.setGalleryLayout);

  const setLayout = useCallback(
    (next: GalleryLayout) => setGalleryLayout(gallery, next),
    [gallery, setGalleryLayout]
  );

  const stepBy = useCallback(
    (by: 1 | -1) => {
      if (!enabled || isOverlayOpen()) return;
      const current = useSettingsStore.getState().galleryLayouts[gallery];
      const next = stepGalleryLayout(current, by);
      if (next !== current) useSettingsStore.getState().setGalleryLayout(gallery, next);
    },
    [enabled, gallery]
  );

  useShortcuts(
    [
      { id: "common.zoomIn", allowInInput: true, onTrigger: () => stepBy(-1) },
      { id: "common.zoomOut", allowInInput: true, onTrigger: () => stepBy(1) },
      {
        id: "galleryLayout.zoomReset",
        allowInInput: true,
        onTrigger: () => {
          if (enabled && !isOverlayOpen()) setLayout("cards");
        },
      },
    ],
    { enabled: true }
  );
  useShortcuts(
    [
      { id: "galleryLayout.cards", onTrigger: () => setLayout("cards") },
      { id: "galleryLayout.small", onTrigger: () => setLayout("small") },
      { id: "galleryLayout.list", onTrigger: () => setLayout("list") },
    ],
    { enabled }
  );

  useEffect(() => {
    let distance = 0;
    let stepped = false;
    let idleTimer: ReturnType<typeof setTimeout> | undefined;
    let gestureDone = false;

    const handleWheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      if (idleTimer !== undefined) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        distance = 0;
        stepped = false;
        idleTimer = undefined;
      }, WHEEL_IDLE_MS);
      if (stepped) return;
      distance += event.deltaY;
      if (Math.abs(distance) < WHEEL_STEP_DISTANCE) return;
      stepped = true;
      stepBy(distance > 0 ? 1 : -1);
    };

    const handleGesture = (event: Event) => {
      event.preventDefault();
      const scale = gestureScale(event);
      if (scale === null || gestureDone) return;
      if (scale <= GESTURE_OUT_SCALE) {
        gestureDone = true;
        stepBy(1);
      } else if (scale >= GESTURE_IN_SCALE) {
        gestureDone = true;
        stepBy(-1);
      }
    };
    const startGesture = (event: Event) => {
      event.preventDefault();
      gestureDone = false;
    };

    window.addEventListener("wheel", handleWheel, { passive: false });
    window.addEventListener("gesturestart", startGesture, { passive: false });
    window.addEventListener("gesturechange", handleGesture, { passive: false });
    return () => {
      if (idleTimer !== undefined) clearTimeout(idleTimer);
      window.removeEventListener("wheel", handleWheel);
      window.removeEventListener("gesturestart", startGesture);
      window.removeEventListener("gesturechange", handleGesture);
    };
  }, [stepBy]);

  return { layout, setLayout };
}
