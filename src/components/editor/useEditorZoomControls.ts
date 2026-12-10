import { useEffect } from "react";
import { useShortcuts } from "@/lib/shortcuts";
import { useSettingsStore } from "@/features/settings/store";

export function wheelZoomDirection(event: WheelEvent): "in" | "out" | null {
  if (!(event.ctrlKey || event.metaKey)) return null;
  if (event.deltaY === 0) return null;
  return event.deltaY < 0 ? "in" : "out";
}

export function useEditorZoomControls(scrollEl: HTMLElement | null) {
  useShortcuts([
    {
      id: "common.zoomIn",
      allowInInput: true,
      onTrigger: () => useSettingsStore.getState().zoomIn(),
    },
    {
      id: "common.zoomOut",
      allowInInput: true,
      onTrigger: () => useSettingsStore.getState().zoomOut(),
    },
    {
      id: "editor.zoomReset",
      allowInInput: true,
      onTrigger: () => useSettingsStore.getState().resetZoom(),
    },
  ]);

  useEffect(() => {
    if (!scrollEl) return;
    const handleWheel = (event: WheelEvent) => {
      const direction = wheelZoomDirection(event);
      if (!direction) return;
      event.preventDefault();
      const store = useSettingsStore.getState();
      if (direction === "in") store.zoomIn();
      else store.zoomOut();
    };
    scrollEl.addEventListener("wheel", handleWheel, { passive: false });
    return () => scrollEl.removeEventListener("wheel", handleWheel);
  }, [scrollEl]);
}
