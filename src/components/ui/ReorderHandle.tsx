import { GripVertical } from "lucide-react";
import { Button as AriaButton } from "react-aria-components/Button";

interface ReorderHandleProps {
  label: string;
  className?: string;
  iconClassName?: string;
  testId?: string;
}

export function ReorderHandle({
  label,
  className = "",
  iconClassName,
  testId,
}: ReorderHandleProps) {
  return (
    <span
      data-drag-handle=""
      data-testid={testId}
      className={`inline-flex shrink-0 cursor-grab rounded text-muted-foreground hover:bg-muted active:cursor-grabbing ${className}`}
    >
      <AriaButton
        slot="drag"
        aria-label={label}
        className="inline-flex rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      >
        <GripVertical className={iconClassName ?? "h-3.5 w-3.5"} aria-hidden="true" />
      </AriaButton>
    </span>
  );
}
