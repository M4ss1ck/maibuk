import {
  BarController,
  BarElement,
  CategoryScale,
  type ChartConfiguration,
  Chart as ChartJs,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  type Plugin,
  PointElement,
  RadarController,
  RadialLinearScale,
  type ScaleOptionsByType,
  Title,
  Tooltip,
} from "chart.js";
import annotationPlugin, { type AnnotationOptions } from "chartjs-plugin-annotation";
import type { Chart } from "../charts";
import type { ChartData } from "./chart-data";

ChartJs.register(
  BarController,
  BarElement,
  CategoryScale,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  RadarController,
  RadialLinearScale,
  Title,
  Tooltip,
  annotationPlugin
);

const PNG_SCALE = 2;
const FIRST_DRAW_MS = 300;
const MANY_POINTS = 60;
const POINT_SHAPES = ["circle", "rect", "triangle", "rectRot", "star", "cross"] as const;
const SERIES_LIGHT = ["#2563eb", "#16a34a", "#d97706", "#7c3aed", "#db2777", "#0891b2"];
const SERIES_DARK = ["#60a5fa", "#4ade80", "#fbbf24", "#a78bfa", "#f472b6", "#22d3ee"];

export interface ChartTheme {
  text: string;
  mutedText: string;
  grid: string;
  background: string;
  threshold: string;
  series: readonly string[];
  font: string;
}

export interface Drawing {
  resize(width: number, height: number): void;
  destroy(): void;
}

export interface DrawOptions {
  chart: Chart;
  data: ChartData;
  theme: ChartTheme;
  language: string;
  animate: boolean;
}

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(`--maibuk-${name}`).trim();
}

export function readTheme(): ChartTheme {
  return {
    text: token("color-foreground"),
    mutedText: token("color-muted-foreground"),
    grid: token("color-border"),
    background: token("color-card"),
    threshold: token("color-error-text"),
    series: token("color-scheme") === "dark" ? SERIES_DARK : SERIES_LIGHT,
    font: token("font-sans") || "sans-serif",
  };
}

export function prefersMotion(): boolean {
  return token("motion") !== "reduce";
}

function paperTheme(): ChartTheme {
  return {
    text: "#1c1917",
    mutedText: "#57534e",
    grid: "#d6d3d1",
    background: "#ffffff",
    threshold: "#b91c1c",
    series: SERIES_LIGHT,
    font: token("font-sans") || "sans-serif",
  };
}

function backdrop(color: string): Plugin {
  return {
    id: "backdrop",
    beforeDraw({ ctx, width, height }) {
      ctx.save();
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    },
  };
}

function configure({ chart, data, theme, language, animate }: DrawOptions): ChartConfiguration {
  const isRadar = chart.type === "radar";
  const isHorizontal = chart.type === "bar" && chart.horizontal;
  const isStacked = chart.type === "bar" && chart.stacked;
  const valueAxis = isHorizontal ? "x" : "y";
  const isCrowded = data.labels.length > MANY_POINTS;
  const number = new Intl.NumberFormat(language);
  const font = { family: theme.font, size: 12 };

  const scale = {
    stacked: isStacked,
    grid: { color: theme.grid },
    border: { color: theme.grid },
    ticks: { color: theme.mutedText, font },
  };
  const levels = data.thresholds.map(({ value }) => value);
  const valueScale = {
    ...scale,
    ...(levels.length > 0 && {
      suggestedMin: Math.min(...levels),
      suggestedMax: Math.max(...levels),
      grace: "5%",
    }),
  };
  const annotations = data.thresholds.map(
    ({ label, value }): AnnotationOptions => ({
      type: "line",
      scaleID: valueAxis,
      value,
      borderColor: theme.threshold,
      borderWidth: 1.5,
      borderDash: [6, 4],
      label: {
        display: true,
        content: label || number.format(value),
        position: isHorizontal ? "start" : "end",
        backgroundColor: theme.background,
        color: theme.threshold,
        font,
        padding: 3,
      },
    })
  );
  const radial: Partial<ScaleOptionsByType<"radialLinear">> = {
    grid: { color: theme.grid },
    angleLines: { color: theme.grid },
    pointLabels: { color: theme.text, font },
    ticks: { color: theme.mutedText, font, backdropColor: "transparent" },
  } as Partial<ScaleOptionsByType<"radialLinear">>;

  return {
    type: chart.type,
    data: {
      labels: data.labels,
      datasets: data.series.map(({ name, values }, i) => {
        const color = theme.series[i % theme.series.length];
        return {
          label: name,
          data: values,
          borderColor: color,
          backgroundColor: isRadar ? `${color}33` : color,
          borderWidth: chart.type === "bar" ? 0 : 2,
          pointStyle: POINT_SHAPES[i % POINT_SHAPES.length],
          pointRadius: isCrowded ? 0 : 3,
          pointBackgroundColor: color,
          fill: isRadar,
        };
      }),
    },
    options: {
      responsive: false,
      animation: animate && { duration: FIRST_DRAW_MS },
      locale: language,
      color: theme.text,
      indexAxis: isHorizontal ? "y" : "x",
      layout: { padding: 12 },
      scales: isRadar
        ? { r: radial }
        : { x: isHorizontal ? valueScale : scale, y: isHorizontal ? scale : valueScale },
      plugins: {
        title: {
          display: chart.title !== "",
          text: chart.title,
          color: theme.text,
          font: { family: theme.font, size: 15, weight: 600 },
        },
        legend: {
          display: data.series.length > 1,
          position: "bottom",
          labels: { color: theme.text, font, usePointStyle: chart.type !== "bar", boxHeight: 7 },
        },
        tooltip: { titleFont: font, bodyFont: font },
        annotation: { annotations },
      },
    },
    plugins: [backdrop(theme.background)],
  };
}

export function drawChart(canvas: HTMLCanvasElement, options: DrawOptions): Drawing {
  canvas.width = options.chart.w;
  canvas.height = options.chart.h;
  const drawing = new ChartJs(canvas, configure(options));
  return {
    resize: (width, height) => drawing.resize(width, height),
    destroy: () => drawing.destroy(),
  };
}

export async function chartPng(
  chart: Chart,
  data: ChartData,
  language: string
): Promise<Uint8Array | null> {
  const canvas = document.createElement("canvas");
  canvas.width = chart.w;
  canvas.height = chart.h;
  const config = configure({ chart, data, theme: paperTheme(), language, animate: false });
  config.options = { ...config.options, devicePixelRatio: PNG_SCALE };
  const drawing = new ChartJs(canvas, config);
  try {
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
    return blob && new Uint8Array(await blob.arrayBuffer());
  } finally {
    drawing.destroy();
  }
}
