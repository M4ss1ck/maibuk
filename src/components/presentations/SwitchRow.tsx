import { Switch } from "@/components/ui/Switch";

export function SwitchRow(props: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-sm font-medium">{props.label}</span>
      <Switch {...props} />
    </div>
  );
}
