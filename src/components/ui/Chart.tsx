import {
  Component,
  type ReactNode,
  lazy,
  Suspense,
  useCallback,
  useId,
  useMemo,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/Button";

export type ChartType = "bar" | "line" | "area" | "pie" | "donut" | "radar";

export interface ChartSeries {
  name: string;
  values: readonly (number | null)[];
}

interface ChartProps {
  title: string;
  type: ChartType;
  labels: readonly string[];
  series: readonly ChartSeries[];
  stacked?: boolean;
  unit?: string;
  height?: "sm" | "md" | "lg";
}

const ChartPlot = lazy(() =>
  import("@/components/ui/ChartPlot").then((module) => ({ default: module.ChartPlot }))
);

const heightClasses = {
  sm: "h-48",
  md: "h-64",
  lg: "h-80",
} as const;

class ChartPlotBoundary extends Component<
  { onError: () => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(): void {
    this.props.onError();
  }

  render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

export function Chart({ title, type, labels, series, stacked, unit, height = "md" }: ChartProps) {
  const { t, i18n } = useTranslation();
  const [dataOpen, setDataOpen] = useState(false);
  const [plotFailed, setPlotFailed] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const tableId = useId();
  const formatValue = useMemo(() => {
    const formatter = new Intl.NumberFormat(i18n.language);
    return (value: number | null) =>
      value === null ? t("chart.noData") : `${formatter.format(value)}${unit ? ` ${unit}` : ""}`;
  }, [i18n.language, unit, t]);
  const handleActiveChange = useCallback((text: string) => setAnnouncement(text), []);
  const handlePlotError = useCallback(() => {
    setPlotFailed(true);
    setDataOpen(true);
  }, []);

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-medium">{title}</h3>
      {plotFailed ? null : (
        <figure aria-label={title}>
          <ChartPlotBoundary onError={handlePlotError}>
            <Suspense
              fallback={
                <div
                  role="img"
                  aria-label={title}
                  className={`${heightClasses[height]} rounded-lg bg-muted`}
                />
              }
            >
              <ChartPlot
                type={type}
                labels={labels}
                series={series}
                stacked={stacked}
                height={height}
                formatValue={formatValue}
                onActiveChange={handleActiveChange}
              />
            </Suspense>
          </ChartPlotBoundary>
        </figure>
      )}
      <Button
        variant="secondary"
        size="sm"
        aria-expanded={dataOpen}
        aria-controls={tableId}
        onClick={() => setDataOpen((open) => !open)}
      >
        {dataOpen ? t("chart.hideData") : t("chart.showData")}
      </Button>
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>
      <div id={tableId}>
        {dataOpen ? (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th scope="col" className="border border-border bg-table-header p-2 text-left" />
                {series.map((item, columnIndex) => (
                  <th
                    key={`${item.name}-${columnIndex}`}
                    scope="col"
                    className="border border-border bg-table-header p-2 text-left"
                  >
                    {item.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {labels.map((label, rowIndex) => (
                <tr key={`${label}-${rowIndex}`}>
                  <th
                    scope="row"
                    className="border border-border bg-table-header p-2 text-left font-medium"
                  >
                    {label}
                  </th>
                  {series.map((item, columnIndex) => {
                    const value = item.values[rowIndex] ?? null;
                    return (
                      <td key={`${item.name}-${columnIndex}`} className="border border-border p-2">
                        {formatValue(value)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </div>
    </section>
  );
}
