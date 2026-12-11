import { useEffect, useState } from "preact/hooks";

export const MOTION_TOKEN = "--maibuk-motion";

export function readReducedMotion(doc: Document = document): boolean {
  const value = getComputedStyle(doc.documentElement).getPropertyValue(MOTION_TOKEN).trim();
  return value === "reduce";
}

export function useReducedMotion(): boolean {
  const [reduce, setReduce] = useState<boolean>(readReducedMotion);

  useEffect(() => {
    const update = () => setReduce(readReducedMotion());
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    update();
    return () => observer.disconnect();
  }, []);

  return reduce;
}
