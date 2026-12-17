import { useEffect, useMemo } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Sector,
  Tooltip,
  XAxis,
  YAxis,
  useActiveTooltipDataPoints,
  useActiveTooltipLabel,
  type PieSectorShapeProps,
} from "recharts";
import type { ChartSeries, ChartType } from "@/components/ui/Chart";
import { prefersReducedMotion } from "@/lib/motion";

interface ChartPlotProps {
  type: ChartType;
  labels: readonly string[];
  series: readonly ChartSeries[];
  stacked?: boolean;
  height: "sm" | "md" | "lg";
  formatValue: (value: number | null) => string;
  onActiveChange: (text: string) => void;
}

const heightPixels = {
  sm: 192,
  md: 256,
  lg: 320,
} as const;

const axisTick = { fill: "var(--color-muted-foreground)", fontSize: 12 };
const axisLine = { stroke: "var(--color-border)" };
const tooltipContentStyle = {
  backgroundColor: "var(--color-card)",
  borderColor: "var(--color-border)",
  color: "var(--color-card-foreground)",
};
const tooltipLabelStyle = { color: "var(--color-muted-foreground)" };
const tooltipItemStyle = { color: "var(--color-card-foreground)" };
const zeroDomain: [(min: number) => number, (max: number) => number] = [
  (min) => Math.min(0, min),
  (max) => Math.max(0, max),
];
const legendStyle = { color: "var(--color-foreground)" };

function seriesColor(index: number) {
  return `var(--color-chart-${index + 1})`;
}

function seriesClassName(index: number) {
  return `chart-series-${index + 1}`;
}

function PieSlice(props: PieSectorShapeProps) {
  const index = props.index ?? 0;
  return <Sector {...props} fill={seriesColor(index)} className={seriesClassName(index)} />;
}

function ActiveTooltipAnnouncer({
  series,
  formatValue,
  onActiveChange,
}: {
  series: readonly ChartSeries[];
  formatValue: (value: number | null) => string;
  onActiveChange: (text: string) => void;
}) {
  const activeLabel = useActiveTooltipLabel();
  const activePoints = useActiveTooltipDataPoints();

  useEffect(() => {
    const point = activePoints?.[0] as Record<string, unknown> | undefined;
    if (point == null) {
      onActiveChange("");
      return;
    }
    const label = activeLabel ?? point.label;
    if (label == null) {
      onActiveChange("");
      return;
    }
    const values = series.map((item, index) => {
      const raw = point[`s${index}`];
      const value = typeof raw === "number" ? raw : null;
      return `${item.name} ${formatValue(value)}`;
    });
    onActiveChange(`${String(label)}: ${values.join(", ")}`);
  }, [activeLabel, activePoints, series, formatValue, onActiveChange]);

  return null;
}

export function ChartPlot({
  type,
  labels,
  series,
  stacked,
  height,
  formatValue,
  onActiveChange,
}: ChartPlotProps) {
  const animate = !prefersReducedMotion();
  const data = useMemo(
    () =>
      labels.map((label, rowIndex) => {
        const row: Record<string, string | number | null> = { label };
        series.forEach((item, seriesIndex) => {
          row[`s${seriesIndex}`] = item.values[rowIndex] ?? null;
        });
        return row;
      }),
    [labels, series]
  );
  const showLegend = series.length > 1 || type === "pie" || type === "donut";
  const formatTick = (value: unknown) =>
    typeof value === "number" ? formatValue(value) : String(value);
  const tooltip = (
    <Tooltip
      contentStyle={tooltipContentStyle}
      labelStyle={tooltipLabelStyle}
      itemStyle={tooltipItemStyle}
      formatter={(value) =>
        typeof value === "number" || value === null ? formatValue(value) : String(value)
      }
    />
  );
  const legend = showLegend ? <Legend wrapperStyle={legendStyle} /> : null;
  const announcer = (
    <ActiveTooltipAnnouncer
      series={series}
      formatValue={formatValue}
      onActiveChange={onActiveChange}
    />
  );
  const stackId = stacked ? "stack" : undefined;

  let chart = null;
  if (type === "bar") {
    chart = (
      <BarChart data={data} accessibilityLayer>
        <CartesianGrid stroke="var(--color-border)" vertical={false} />
        <XAxis dataKey="label" tick={axisTick} axisLine={axisLine} tickLine={axisLine} />
        <YAxis
          domain={zeroDomain}
          tick={axisTick}
          axisLine={axisLine}
          tickLine={axisLine}
          tickFormatter={formatTick}
        />
        {tooltip}
        {legend}
        {series.map((item, index) => (
          <Bar
            key={`${item.name}-${index}`}
            dataKey={`s${index}`}
            name={item.name}
            stackId={stackId}
            fill={seriesColor(index)}
            className={seriesClassName(index)}
            isAnimationActive={animate}
          />
        ))}
        {announcer}
      </BarChart>
    );
  } else if (type === "line") {
    chart = (
      <LineChart data={data} accessibilityLayer>
        <CartesianGrid stroke="var(--color-border)" vertical={false} />
        <XAxis dataKey="label" tick={axisTick} axisLine={axisLine} tickLine={axisLine} />
        <YAxis tick={axisTick} axisLine={axisLine} tickLine={axisLine} tickFormatter={formatTick} />
        {tooltip}
        {legend}
        {series.map((item, index) => (
          <Line
            key={`${item.name}-${index}`}
            dataKey={`s${index}`}
            name={item.name}
            stroke={seriesColor(index)}
            className={seriesClassName(index)}
            connectNulls={false}
            isAnimationActive={animate}
          />
        ))}
        {announcer}
      </LineChart>
    );
  } else if (type === "area") {
    chart = (
      <AreaChart data={data} accessibilityLayer>
        <CartesianGrid stroke="var(--color-border)" vertical={false} />
        <XAxis dataKey="label" tick={axisTick} axisLine={axisLine} tickLine={axisLine} />
        <YAxis
          domain={zeroDomain}
          tick={axisTick}
          axisLine={axisLine}
          tickLine={axisLine}
          tickFormatter={formatTick}
        />
        {tooltip}
        {legend}
        {series.map((item, index) => (
          <Area
            key={`${item.name}-${index}`}
            dataKey={`s${index}`}
            name={item.name}
            stackId={stackId}
            fill={seriesColor(index)}
            stroke={seriesColor(index)}
            className={seriesClassName(index)}
            connectNulls={false}
            isAnimationActive={animate}
          />
        ))}
        {announcer}
      </AreaChart>
    );
  } else if (type === "pie" || type === "donut") {
    chart = (
      <PieChart accessibilityLayer>
        {tooltip}
        {legend}
        <Pie
          data={data}
          dataKey="s0"
          nameKey="label"
          name={series[0]?.name}
          innerRadius={type === "donut" ? "55%" : 0}
          outerRadius="80%"
          shape={PieSlice}
          stroke="var(--color-card)"
          isAnimationActive={animate}
        />
        {announcer}
      </PieChart>
    );
  } else {
    chart = (
      <RadarChart data={data} accessibilityLayer>
        <PolarGrid stroke="var(--color-border)" />
        <PolarAngleAxis dataKey="label" tick={axisTick} />
        <PolarRadiusAxis tick={axisTick} axisLine={axisLine} tickFormatter={formatTick} />
        {tooltip}
        {legend}
        {series.map((item, index) => (
          <Radar
            key={`${item.name}-${index}`}
            dataKey={`s${index}`}
            name={item.name}
            stroke={seriesColor(index)}
            fill={seriesColor(index)}
            fillOpacity={0.25}
            className={seriesClassName(index)}
            connectNulls={false}
            isAnimationActive={animate}
          />
        ))}
        {announcer}
      </RadarChart>
    );
  }

  return (
    <ResponsiveContainer
      width="100%"
      height="100%"
      initialDimension={{ width: 640, height: heightPixels[height] }}
    >
      {chart}
    </ResponsiveContainer>
  );
}
