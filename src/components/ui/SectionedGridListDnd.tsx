// biome-ignore-all lint/correctness/noComponentHookFactories: the factory builds each component once, never during a render.
import { createContext, useContext, useMemo } from "react";
import type { ReactNode, RefObject } from "react";
import { CollectionRendererContext } from "react-aria-components";
import type { CollectionRenderer, DropTarget } from "react-aria-components";
import type { useDragAndDrop } from "react-aria-components/useDragAndDrop";

type RenderDropIndicator = CollectionRenderer extends {
  CollectionRoot: React.ComponentType<infer P>;
}
  ? P extends { renderDropIndicator?: infer R }
    ? R
    : never
  : never;

const RootDropIndicatorContext = createContext<RenderDropIndicator | undefined>(undefined);

function sectionAwareRendererOver(base: CollectionRenderer): CollectionRenderer {
  const BaseRoot = base.CollectionRoot;
  const BaseBranch = base.CollectionBranch;
  return {
    ...base,
    CollectionRoot: function SectionAwareCollectionRoot(props) {
      return (
        <RootDropIndicatorContext.Provider value={props.renderDropIndicator}>
          <BaseRoot {...props} />
        </RootDropIndicatorContext.Provider>
      );
    },
    CollectionBranch: function SectionAwareCollectionBranch(props) {
      const inherited = useContext(RootDropIndicatorContext);
      return <BaseBranch {...props} renderDropIndicator={props.renderDropIndicator ?? inherited} />;
    },
  };
}

export function SectionDropIndicators({ children }: { children: ReactNode }) {
  const base = useContext(CollectionRendererContext);
  const renderer = useMemo(() => sectionAwareRendererOver(base), [base]);
  return (
    <CollectionRendererContext.Provider value={renderer}>
      {children}
    </CollectionRendererContext.Provider>
  );
}

type DropTargetDelegate = NonNullable<Parameters<typeof useDragAndDrop>[0]["dropTargetDelegate"]>;

export class SectionedDropTargetDelegate implements DropTargetDelegate {
  constructor(private readonly gridRef: RefObject<HTMLElement | null>) {}

  getDropTargetFromPoint(
    _x: number,
    y: number,
    isValidDropTarget: (target: DropTarget) => boolean
  ): DropTarget {
    const grid = this.gridRef.current;
    if (!grid) return { type: "root" };
    const rows = [...grid.querySelectorAll<HTMLElement>('[role="row"][data-key]')]
      .filter((row) => row.closest('[role="grid"]') === grid)
      .map((row) => ({ row, top: row.getBoundingClientRect().top }))
      .sort((a, b) => a.top - b.top)
      .map(({ row }) => row);
    if (rows.length === 0) return { type: "root" };

    const clientY = y + grid.getBoundingClientRect().top;
    const candidates: DropTarget[] = [];
    const index = rows.findIndex((row) => {
      const rect = row.getBoundingClientRect();
      return clientY < rect.top + rect.height / 2;
    });
    if (index === -1) {
      candidates.push({
        type: "item",
        key: rows[rows.length - 1].dataset.key!,
        dropPosition: "after",
      });
    } else {
      candidates.push({ type: "item", key: rows[index].dataset.key!, dropPosition: "before" });
      if (index > 0) {
        candidates.push({ type: "item", key: rows[index - 1].dataset.key!, dropPosition: "after" });
      }
    }
    return candidates.find(isValidDropTarget) ?? { type: "root" };
  }
}
