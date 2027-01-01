import {
  generateJSON,
  generateText,
  getSchema,
  getText,
  getTextSerializersFromSchema,
  type Extensions,
  type TextSerializer,
} from "@tiptap/core";
import { DOMParser as ProseMirrorDOMParser, type Schema } from "@tiptap/pm/model";
import { createRichTextExtensions } from "@/components/editor/extensions/createRichTextExtensions";
import { storedHtmlParseOptions } from "@/components/editor/stored-html";

let extensions: Extensions | null = null;
let schema: Schema | null = null;
let parser: ProseMirrorDOMParser | null = null;
let serializers: Record<string, TextSerializer> | null = null;
let htmlParser: DOMParser | null = null;

function editorExtensions(): Extensions {
  extensions ??= createRichTextExtensions();
  return extensions;
}

function removeWhitespaces(node: Element): void {
  for (let i = node.childNodes.length - 1; i >= 0; i -= 1) {
    const child = node.childNodes[i];
    if (
      child.nodeType === Node.TEXT_NODE &&
      child.nodeValue &&
      /^(\n\s\s|\n)$/.test(child.nodeValue)
    ) {
      node.removeChild(child);
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      removeWhitespaces(child as Element);
    }
  }
}

export function htmlToPlainText(html: string | null | undefined): string {
  if (!html) return "";
  if (typeof window === "undefined") {
    return generateText(generateJSON(html, editorExtensions()), editorExtensions());
  }

  schema ??= getSchema(editorExtensions());
  parser ??= ProseMirrorDOMParser.fromSchema(schema);
  serializers ??= getTextSerializersFromSchema(schema);
  htmlParser ??= new window.DOMParser();
  const body = htmlParser.parseFromString(`<body>${html}</body>`, "text/html").body;
  removeWhitespaces(body);
  return getText(parser.parse(body, storedHtmlParseOptions(html)), {
    blockSeparator: "\n\n",
    textSerializers: serializers,
  });
}
