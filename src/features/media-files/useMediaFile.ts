import { useEffect, useState } from "react";
import { readMediaFile } from "@/features/media-files/media-files";

export type LoadedMediaFile = { state: "loading" | "missing" } | { state: "ready"; url: string };

export function useMediaFile(id: string): LoadedMediaFile {
  const [loaded, setLoaded] = useState<{ id: string; file: LoadedMediaFile } | null>(null);
  useEffect(() => {
    let url: string | null = null;
    let stale = false;
    readMediaFile(id)
      .catch((error: unknown) => {
        console.error("Could not read a Media File:", error);
        return null;
      })
      .then((file) => {
        if (stale) return;
        if (file) url = URL.createObjectURL(file);
        setLoaded({ id, file: url ? { state: "ready", url } : { state: "missing" } });
      });
    return () => {
      stale = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);
  return loaded?.id === id ? loaded.file : { state: "loading" };
}
