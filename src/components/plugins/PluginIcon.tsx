import { createElement } from "react";
import { Puzzle } from "lucide-react";
import { DynamicIcon, type IconName } from "lucide-react/dynamic";
import {
  type InlineIcon,
  type PluginIconSpec,
  allowedInlineElements,
  isInlineIcon,
} from "@/features/plugins/inline-icon";

export function PluginIcon({ icon, className }: { icon?: PluginIconSpec; className?: string }) {
  if (icon !== undefined && isInlineIcon(icon)) {
    return <InlineIconSvg icon={icon} className={className} />;
  }
  const isLucideName = icon !== undefined && !icon.endsWith(".svg");
  if (isLucideName) {
    return (
      <DynamicIcon
        name={icon as IconName}
        className={className}
        fallback={() => <Puzzle className={className} />}
      />
    );
  }
  return <Puzzle className={className} />;
}

function InlineIconSvg({ icon, className }: { icon: InlineIcon; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {allowedInlineElements(icon.elements).map(([tag, attrs], index) =>
        createElement(tag, { key: index, ...attrs })
      )}
    </svg>
  );
}
