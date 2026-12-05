import { WIDGET_DEFAULT_SIZE } from "@/features/canvas/widget";
import calculatorHtml from "./templates/calculator.html?raw";
import diceHtml from "./templates/dice.html?raw";

/** The empty starting document for a new Canvas Widget. No author-facing text. */
export const BLANK_WIDGET_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title></title>
<style>
:root { color-scheme: light; }
:root[data-theme="dark"] { color-scheme: dark; }
body {
  margin: 0;
  padding: 16px;
  font-family: var(--maibuk-font-sans, system-ui, sans-serif);
  background: var(--maibuk-color-background, Canvas);
  color: var(--maibuk-color-foreground, CanvasText);
}
</style>
</head>
<body></body>
</html>`;

/** A starting point offered by the Widget insert picker. */
export interface WidgetTemplate {
  id: "blank" | "calculator" | "dice";
  html: string;
  width: number;
  height: number;
  live: boolean;
}

/** The picker's choices, in the order it lists them. */
export const WIDGET_TEMPLATES: readonly WidgetTemplate[] = [
  { id: "blank", html: BLANK_WIDGET_HTML, ...WIDGET_DEFAULT_SIZE, live: false },
  { id: "calculator", html: calculatorHtml, width: 300, height: 480, live: true },
  { id: "dice", html: diceHtml, width: 360, height: 480, live: false },
];
