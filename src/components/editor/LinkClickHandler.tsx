import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import type { TFunction } from "i18next";
import type { Editor } from "@tiptap/react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui";
import { getClipboard, openExternal } from "@/lib/platform";
import { isInternalLink } from "@/features/links/link-uri";
import { navigateToLinkTarget } from "@/features/links/navigate";
import { useBoundShortcutIds } from "@/lib/bound-shortcuts";
import { isModKey } from "@/lib/keyboard";

interface LinkClickDialogProps {
  editor: Editor;
}

interface LinkActivationDialogProps {
  url: string;
  onClose: () => void;
  onRemove?: () => void;
}

export function useLinkActivation() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return useCallback(
    (href: string): string | null => {
      if (isInternalLink(href)) {
        void navigateToLinkTarget(href, navigate, (key) => toast.error(t(key)));
        return null;
      }
      return href;
    },
    [navigate, t]
  );
}

export async function copyLinkToClipboard(url: string, t: TFunction) {
  try {
    const clipboard = await getClipboard();
    await clipboard.writeText(url);
    toast.success(t("common.copied"));
  } catch (e) {
    console.error("Failed to copy link:", e);
  }
}

export function LinkActivationDialog({ url, onClose, onRemove }: LinkActivationDialogProps) {
  const { t } = useTranslation();

  const handleOpenLink = () => {
    openExternal(url);
    onClose();
  };

  const handleCopyLink = async () => {
    await copyLinkToClipboard(url, t);
    onClose();
  };

  return createPortal(
    <Modal
      isOpen
      onClose={onClose}
      title={t("editor.openLink")}
      footer={
        <div className="flex gap-2 w-full">
          {onRemove && (
            <Button variant="destructive" onClick={onRemove}>
              {t("editor.removeLink")}
            </Button>
          )}
          <Button variant="secondary" onClick={handleCopyLink} className="flex-1">
            {t("editor.copyUrl")}
          </Button>
          <Button onClick={handleOpenLink} className="flex-1">
            {t("editor.openLink")}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">{t("editor.externalLinkConfirm")}</p>
        <div className="p-3 bg-muted rounded-lg break-all">
          <code className="text-sm text-foreground">{url}</code>
        </div>
      </div>
    </Modal>,
    document.body
  );
}

export function LinkClickHandler({ editor }: LinkClickDialogProps) {
  const activateLink = useLinkActivation();
  const [url, setUrl] = useState<string | null>(null);
  useBoundShortcutIds(["editor.followLink"]);

  useEffect(() => {
    const openLink = (href: string) => {
      const external = activateLink(href);
      if (external) setUrl(external);
    };

    const handleClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      const link = target.closest("a.editor-link");

      if (link) {
        event.preventDefault();
        event.stopPropagation();
        if (!(document.getSelection()?.isCollapsed ?? true)) return;

        const href = link.getAttribute("href");
        if (href) {
          openLink(href);
        }
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isModKey(event) || event.key !== "Enter") return;
      const { from, to } = editor.state.selection;
      if (from !== to) return;
      const { $from } = editor.state.selection;
      const link =
        $from.marks().find((mark) => mark.type.name === "link") ??
        $from.nodeBefore?.marks.find((mark) => mark.type.name === "link");
      const href = link?.attrs.href as string | undefined;
      if (!href) return;
      event.preventDefault();
      event.stopPropagation();
      openLink(href);
    };

    const editorElement = editor.view.dom;
    editorElement.addEventListener("click", handleClick);
    editorElement.addEventListener("keydown", handleKeyDown, true);

    return () => {
      editorElement.removeEventListener("click", handleClick);
      editorElement.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [editor, activateLink]);

  const handleRemove = () => {
    editor.chain().focus().unsetLink().run();
    setUrl(null);
  };

  if (!url) return null;

  return <LinkActivationDialog url={url} onClose={() => setUrl(null)} onRemove={handleRemove} />;
}
