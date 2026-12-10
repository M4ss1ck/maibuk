import { Slice, Fragment, Node } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Extension } from "@tiptap/core";
import type { EditorView } from "@tiptap/pm/view";
import { useSettingsStore } from "@/features/settings/store";
import { cleanPastedHtml } from "@/components/editor/paste-cleanup";
import { looksLikeMarkdown } from "@/features/markdown";
import { shouldPromptMarkdownPaste } from "@/components/editor/extensions/paste-markdown-guard";
import { hasRichFormatting } from "@/components/editor/clipboard";
import { claimPastedImage } from "@/lib/pasted-image";
import i18n from "@/i18n";
import { toast } from "@/components/ui/Toast";
import { blobImageToDataUrl } from "@/components/editor/blob-image";

export interface PasteHandlerOptions {
  onMarkdownPaste: ((text: string) => void) | null;
}

export const PasteHandler = Extension.create<PasteHandlerOptions>({
  name: "pasteHandler",

  addOptions() {
    return {
      onMarkdownPaste: null,
    };
  },

  addProseMirrorPlugins() {
    const options = this.options;
    let pendingPlainPaste = false;

    return [
      new Plugin({
        key: new PluginKey("pasteHandler"),
        props: {
          handlePaste(view, event) {
            const plainPaste = pendingPlainPaste;
            pendingPlainPaste = false;

            const clipboardData = event.clipboardData;
            if (!clipboardData) return false;

            const pastedImage = claimPastedImage(event, { capture: false });
            if (pastedImage) {
              pastedImage
                .then((image) => image && readImageAsDataUrl(image, view))
                .catch((error: unknown) => {
                  if (error === "too large") return;
                  reportPastedImageFailure();
                });
              return true;
            }

            if (options.onMarkdownPaste) {
              const text = clipboardData.getData("text/plain");
              const htmlPayload = clipboardData.getData("text/html");
              const isPlainSource = !htmlPayload || !hasRichFormatting(htmlPayload);
              if (
                text &&
                isPlainSource &&
                shouldPromptMarkdownPaste(view.state, { plainPaste }) &&
                useSettingsStore.getState().promptMarkdownOnPaste &&
                looksLikeMarkdown(text)
              ) {
                options.onMarkdownPaste(text);
                return true;
              }
            }

            const html = clipboardData.getData("text/html");
            if (html && /\bblob:/.test(html)) {
              convertBlobImagesInHtml(html, view);
              return true;
            }

            return false;
          },

          handleDrop(view, event) {
            pendingPlainPaste = false;
            const dataTransfer = event.dataTransfer;
            if (!dataTransfer) return false;

            if (dataTransfer.files?.length) {
              const imageFile = Array.from(dataTransfer.files).find((f) =>
                f.type.startsWith("image/")
              );
              if (!imageFile) return false;

              event.preventDefault();
              readImageAsDataUrl(imageFile, view, event);
              return true;
            }

            const html = dataTransfer.getData("text/html");
            if (html && /\bblob:/.test(html)) {
              event.preventDefault();
              convertBlobImagesInHtml(html, view, event);
              return true;
            }

            return false;
          },
          transformPastedHTML(html: string) {
            pendingPlainPaste = false;
            const settings = useSettingsStore.getState().pasteCleanup;
            return cleanPastedHtml(html, settings);
          },

          transformPastedText(text: string, plain: boolean) {
            pendingPlainPaste = plain;
            return text;
          },

          transformPasted(slice: Slice) {
            const processFragment = (fragment: Fragment): Fragment => {
              const nodes: Node[] = [];

              fragment.forEach((node) => {
                if (node.isText) {
                  nodes.push(node);
                } else if (node.content.size > 0) {
                  const newContent = processFragment(node.content);
                  nodes.push(node.copy(newContent));
                } else {
                  nodes.push(node);
                }
              });

              return Fragment.from(nodes);
            };

            const newContent = processFragment(slice.content);

            const containsImageNode = (fragment: Fragment): boolean => {
              let found = false;
              fragment.forEach((child) => {
                if (found) return;
                if (child.type.name === "image") {
                  found = true;
                  return;
                }
                if (child.content.size > 0) {
                  found = containsImageNode(child.content);
                }
              });
              return found;
            };

            let newOpenStart = slice.openStart;
            let newOpenEnd = slice.openEnd;

            if (containsImageNode(newContent)) {
              newOpenStart = 0;
              newOpenEnd = 0;
            }

            if (slice.openStart > 0 && newContent.firstChild) {
              const firstNode = newContent.firstChild;
              const hasIndentAttrs =
                (firstNode.attrs.indent && firstNode.attrs.indent > 0) ||
                (firstNode.attrs.firstLineIndent && firstNode.attrs.firstLineIndent !== null);

              if (hasIndentAttrs) {
                newOpenStart = 0;
              }
            }

            return new Slice(newContent, newOpenStart, newOpenEnd);
          },
        },
      }),
    ];
  },
});

function reportPastedImageFailure(): void {
  toast.error(i18n.t("editor.imageInsertFailed"));
}

function readImageAsDataUrl(file: Blob, view: EditorView, dropEvent?: DragEvent): void {
  const reader = new FileReader();
  reader.onerror = () => {
    reportPastedImageFailure();
  };
  reader.onload = () => {
    const src = typeof reader.result === "string" ? reader.result : null;
    if (!src) {
      reportPastedImageFailure();
      return;
    }

    const imageType = view.state.schema.nodes.image;
    if (!imageType) return;

    const node = imageType.create({ src, alt: null, title: null });

    if (dropEvent) {
      const coordinates = view.posAtCoords({
        left: dropEvent.clientX,
        top: dropEvent.clientY,
      });
      if (coordinates) {
        const tr = view.state.tr.insert(coordinates.pos, node).setMeta("metrics:source", "paste");
        view.dispatch(tr.scrollIntoView());
        return;
      }
    }

    const tr = view.state.tr.replaceSelectionWith(node).setMeta("metrics:source", "paste");
    view.dispatch(tr.scrollIntoView());
  };
  reader.readAsDataURL(file);
}

async function convertBlobImagesInHtml(
  html: string,
  view: EditorView,
  dropEvent?: DragEvent
): Promise<void> {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const blobImages = Array.from(doc.querySelectorAll<HTMLImageElement>('img[src^="blob:"]'));

  if (blobImages.length === 0) return;

  const dataUrls = await Promise.all(
    blobImages.map(async (img) => {
      try {
        return await blobImageToDataUrl(img.src);
      } catch {
        return img.src;
      }
    })
  );

  const imageType = view.state.schema.nodes.image;
  if (!imageType) return;

  const nodes = dataUrls.map((src) => imageType.create({ src, alt: null, title: null }));

  let tr = view.state.tr;

  if (dropEvent) {
    let coordinates: { pos: number } | null = null;
    try {
      coordinates = view.posAtCoords({ left: dropEvent.clientX, top: dropEvent.clientY });
    } catch {
      coordinates = null;
    }
    if (coordinates) {
      tr = tr.insert(coordinates.pos, Fragment.from(nodes));
      view.dispatch(tr.setMeta("metrics:source", "paste").scrollIntoView());
      return;
    }
  }

  for (const node of nodes) {
    tr = tr.replaceSelectionWith(node);
  }

  if (tr.docChanged) {
    view.dispatch(tr.setMeta("metrics:source", "paste").scrollIntoView());
  }
}

export default PasteHandler;
