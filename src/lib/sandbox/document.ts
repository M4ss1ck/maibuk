export function createSandboxElement(doc: Document): HTMLIFrameElement {
  const element = doc.createElement("iframe");
  element.setAttribute("sandbox", "allow-scripts");
  return element;
}

export function hostDocument(csp: string, body: string): string {
  return `<!doctype html>
<html>
<head>
<meta http-equiv="Content-Security-Policy" content="${csp}">
</head>
<body>
${body}
</body>
</html>
`;
}
