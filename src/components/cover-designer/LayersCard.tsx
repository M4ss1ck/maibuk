import { useRef, useState } from "react";
import { ChevronsDown, Eye, EyeOff, Lock, Unlock, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ItemActionsMenu, type ItemAction } from "@/components/ui/ItemActionsMenu";
import { Tooltip } from "@/components/ui/Tooltip";
import {
  COVER_DRAFT_ID,
  type CoverEditor,
  type CoverEditorSnapshot,
} from "@/features/covers/editor/cover-editor";
import type { CoverLayer } from "@/features/covers/scene/v2";
import { isIgnoredKeyEvent } from "@/lib/shortcut-keys";

export interface LayersCardProps {
  editor: CoverEditor;
  snapshot: CoverEditorSnapshot;
  readOnly: boolean;
  onOpenProperties: () => void;
  onClose: () => void;
  fullHeight: boolean;
  onToggleFullHeight: () => void;
}

const KIND_KEYS = {
  label: "cover.svg.layers.kindLabel",
  picture: "cover.svg.layers.kindPicture",
  shape: "cover.svg.layers.kindShape",
  line: "cover.svg.layers.kindLine",
  fill: "cover.svg.layers.kindFill",
} as const;

function NameEditor({
  layer,
  editor,
  onDone,
}: {
  layer: CoverLayer;
  editor: CoverEditor;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(layer.name);
  const finished = useRef(false);

  const commit = () => {
    if (finished.current) return;
    finished.current = true;
    const name = draft.trim();
    if (name && name !== layer.name) {
      editor.dispatch({ type: "rename", id: layer.id, name });
    }
    onDone();
  };

  return (
    <Input
      autoFocus
      value={draft}
      aria-label={t("cover.svg.layers.rename")}
      className="min-w-0 flex-1 px-1 py-0.5 text-sm"
      onChange={(event) => setDraft(event.target.value)}
      onClick={(event) => event.stopPropagation()}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !isIgnoredKeyEvent(event.nativeEvent)) {
          event.preventDefault();
          commit();
        }
        if (event.key === "Escape") {
          event.preventDefault();
          finished.current = true;
          onDone();
        }
      }}
    />
  );
}

export function LayersCard({
  editor,
  snapshot,
  readOnly,
  onOpenProperties,
  onClose,
  fullHeight,
  onToggleFullHeight,
}: LayersCardProps) {
  const { t } = useTranslation();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // The scene stores bottom-to-top paint order; the card reads top-to-bottom.
  // A drawing draft is a preview, not a Layer yet.
  const ordered = snapshot.scene.layers
    .filter((layer) => !layer.id.startsWith(COVER_DRAFT_ID))
    .reverse();

  return (
    <section
      className="flex min-h-0 flex-col"
      aria-label={t("cover.svg.layers.title")}
      data-cover-card="layers"
      data-full-height={fullHeight}
      data-tutorial="cover-designer.layers cover-designer.labels cover-designer.pictures"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border pb-1">
        <h2 className="min-w-0 flex-1 truncate text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t("cover.svg.layers.title")}
        </h2>
        <button
          type="button"
          data-cover-expand=""
          aria-label={t("cover.svg.expandLayers")}
          aria-pressed={fullHeight}
          className="shrink-0 rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          onClick={onToggleFullHeight}
        >
          <ChevronsDown className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={t("cover.svg.closeLayers")}
          className="shrink-0 rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          onClick={onClose}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <ul
        data-testid="cover-svg-layers"
        aria-label={t("cover.svg.layers.title")}
        className="min-h-0 flex-1 overflow-y-auto py-1"
      >
        {ordered.length === 0 && (
          <li className="px-3 py-4 text-sm text-muted-foreground">{t("cover.svg.layers.empty")}</li>
        )}
        {ordered.map((layer, index) => {
          const isSelected = snapshot.selectedId === layer.id;
          const hideLabel = t(layer.hidden ? "cover.svg.layers.show" : "cover.svg.layers.hide", {
            name: layer.name,
          });
          const lockLabel = t(layer.locked ? "cover.svg.layers.unlock" : "cover.svg.layers.lock", {
            name: layer.name,
          });
          const actions: ItemAction[] = [
            // command-exempt: acts on this row's Layer, which need not be selected
            {
              id: "rename",
              label: t("cover.svg.layers.rename"),
              isDisabled: readOnly,
              onAction: () => setEditingId(layer.id),
            },
            {
              id: "moveUp",
              commandId: "coverDesigner.bringForward",
              label: t("cover.svg.layers.moveUp"),
              isDisabled: readOnly || index === 0,
              onAction: () => editor.dispatch({ type: "moveUp", id: layer.id }),
            },
            {
              id: "moveDown",
              commandId: "coverDesigner.sendBackward",
              label: t("cover.svg.layers.moveDown"),
              isDisabled: readOnly || index === ordered.length - 1,
              onAction: () => editor.dispatch({ type: "moveDown", id: layer.id }),
            },
            // command-exempt: acts on this row's Layer, which need not be selected
            {
              id: "hide",
              label: t(
                layer.hidden ? "cover.svg.layers.showAction" : "cover.svg.layers.hideAction"
              ),
              isDisabled: readOnly,
              onAction: () => editor.dispatch({ type: "toggleHidden", id: layer.id }),
            },
            // command-exempt: acts on this row's Layer, which need not be selected
            {
              id: "lock",
              label: t(
                layer.locked ? "cover.svg.layers.unlockAction" : "cover.svg.layers.lockAction"
              ),
              isDisabled: readOnly,
              onAction: () => editor.dispatch({ type: "toggleLocked", id: layer.id }),
            },
            {
              id: "delete",
              commandId: "common.delete",
              label: t("cover.svg.layers.delete"),
              isDestructive: true,
              isDisabled: readOnly,
              onAction: () => editor.dispatch({ type: "remove", id: layer.id }),
            },
            // command-exempt: acts on this row's Layer, which need not be selected
            {
              id: "properties",
              label: t("cover.svg.layers.properties"),
              onAction: () => {
                editor.dispatch({ type: "select", id: layer.id });
                onOpenProperties();
              },
            },
          ];

          return (
            <li
              key={layer.id}
              data-layer-id={layer.id}
              className={`group flex items-center gap-1 border-l-2 px-2 py-1.5 ${
                isSelected ? "border-primary bg-primary/10" : "border-transparent hover:bg-muted"
              }`}
            >
              {editingId === layer.id ? (
                <NameEditor
                  key={layer.id}
                  layer={layer}
                  editor={editor}
                  onDone={() => setEditingId(null)}
                />
              ) : (
                <Button
                  variant="ghost"
                  aria-current={isSelected ? "true" : undefined}
                  className="min-w-0 flex-1 justify-start gap-0 px-1 py-0.5 text-left hover:bg-transparent"
                  onClick={() => editor.dispatch({ type: "select", id: layer.id })}
                >
                  <span className="block min-w-0 flex-1">
                    <span className="block truncate text-sm text-foreground">{layer.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {t(KIND_KEYS[layer.kind])}
                    </span>
                  </span>
                </Button>
              )}
              <Tooltip content={hideLabel}>
                <button
                  type="button"
                  aria-label={hideLabel}
                  aria-pressed={layer.hidden}
                  disabled={readOnly}
                  className="shrink-0 rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
                  onClick={() => editor.dispatch({ type: "toggleHidden", id: layer.id })}
                >
                  {layer.hidden ? (
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </Tooltip>
              <Tooltip content={lockLabel}>
                <button
                  type="button"
                  aria-label={lockLabel}
                  aria-pressed={layer.locked}
                  disabled={readOnly}
                  className="shrink-0 rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
                  onClick={() => editor.dispatch({ type: "toggleLocked", id: layer.id })}
                >
                  {layer.locked ? (
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </Tooltip>
              <ItemActionsMenu
                label={t("cover.svg.layers.menu", { name: layer.name })}
                actions={actions}
                isOpen={openMenuId === layer.id}
                onOpenChange={(open) => setOpenMenuId(open ? layer.id : null)}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
