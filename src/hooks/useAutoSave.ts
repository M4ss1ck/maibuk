import { useRef, useEffect, useCallback, useMemo } from "react";

export type DebouncedCallback<T> = T & {
  cancel: () => void;
  flush: () => (T extends (...args: any[]) => infer R ? R : never) | undefined;
};

export function useDebouncedCallback<T extends (...args: any[]) => any>(
  callback: T,
  delay: number
): DebouncedCallback<T> {
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingArgsRef = useRef<Parameters<T> | null>(null);
  const callbackRef = useRef(callback);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  const debouncedCallback = useMemo(() => {
    const debounced = (...args: Parameters<T>) => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }

      pendingArgsRef.current = args;
      timeoutRef.current = setTimeout(() => {
        timeoutRef.current = null;
        pendingArgsRef.current = null;
        callbackRef.current(...args);
      }, delay);
    };
    debounced.cancel = () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      pendingArgsRef.current = null;
    };
    debounced.flush = () => {
      const args = pendingArgsRef.current;
      if (!timeoutRef.current || !args) return undefined;
      debounced.cancel();
      return callbackRef.current(...args);
    };
    return debounced as DebouncedCallback<T>;
  }, [delay]);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
        pendingArgsRef.current = null;
      }
    };
  }, []);

  return debouncedCallback;
}

export function useAutoSave<T>(saveFunction: (data: T) => Promise<void>, delay: number = 1000) {
  const statusRef = useRef<"idle" | "saving" | "saved" | "error">("idle");
  const pendingDataRef = useRef<T | null>(null);
  const isSavingRef = useRef(false);

  const save = useCallback(
    async (data: T) => {
      if (isSavingRef.current) {
        pendingDataRef.current = data;
        return;
      }

      isSavingRef.current = true;
      statusRef.current = "saving";

      try {
        await saveFunction(data);
        statusRef.current = "saved";

        if (pendingDataRef.current !== null) {
          const pending = pendingDataRef.current;
          pendingDataRef.current = null;
          isSavingRef.current = false;
          await save(pending);
        }
      } catch (error) {
        console.error("Auto-save error:", error);
        statusRef.current = "error";
      } finally {
        isSavingRef.current = false;
      }
    },
    [saveFunction]
  );

  const debouncedSave = useDebouncedCallback(save, delay);

  return {
    save: debouncedSave,
    getStatus: () => statusRef.current,
  };
}
