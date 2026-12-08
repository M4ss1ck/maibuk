import type { ReactNode } from "react";

/**
 * One field in the Cover Properties card: its visible label over the control,
 * styled like an Input's label, so number fields, selects, and colour swatches
 * start on the same row instead of some sitting higher than their neighbours.
 */
export function PropertyField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="w-full">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
    </div>
  );
}
