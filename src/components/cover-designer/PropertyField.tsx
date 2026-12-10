import type { ReactNode } from "react";

export function PropertyField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="w-full">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
    </div>
  );
}
