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
