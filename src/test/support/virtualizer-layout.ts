const LAYOUT_PROPS = ["clientWidth", "clientHeight"] as const;

export function mockVirtualizerLayout({ height = 4000, width = 900 } = {}): () => void {
  const sizes: Record<(typeof LAYOUT_PROPS)[number], number> = {
    clientWidth: width,
    clientHeight: height,
  };
  const saved = LAYOUT_PROPS.map((name) => ({
    name,
    descriptor: Object.getOwnPropertyDescriptor(HTMLElement.prototype, name),
  }));
  Object.defineProperties(
    HTMLElement.prototype,
    Object.fromEntries(
      LAYOUT_PROPS.map((name) => [name, { configurable: true, get: () => sizes[name] }])
    )
  );
  return () => {
    for (const { name, descriptor } of saved) {
      if (descriptor) Object.defineProperty(HTMLElement.prototype, name, descriptor);
      else Reflect.deleteProperty(HTMLElement.prototype, name);
    }
  };
}

export function mockVirtualizer({
  rowHeight,
  height,
  width,
}: {
  rowHeight: number;
  height?: number;
  width?: number;
}): () => void {
  const restoreLayout = mockVirtualizerLayout({ height, width });
  const restoreRows = mockRowScrollHeight(rowHeight);
  return () => {
    restoreRows();
    restoreLayout();
  };
}

export function mockRowScrollHeight(px: number): () => void {
  const saved = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollHeight");
  Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
    configurable: true,
    get(this: HTMLElement) {
      return this.getAttribute("role") === "row" || this.style.position === "absolute" ? px : 0;
    },
  });
  return () => {
    if (saved) Object.defineProperty(HTMLElement.prototype, "scrollHeight", saved);
    else Reflect.deleteProperty(HTMLElement.prototype, "scrollHeight");
  };
}

export function mockScrollEventOnScrollTopWrite(): () => void {
  const saved = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollTop");
  const values = new WeakMap<HTMLElement, number>();
  Object.defineProperty(HTMLElement.prototype, "scrollTop", {
    configurable: true,
    get(this: HTMLElement) {
      return values.get(this) ?? 0;
    },
    set(this: HTMLElement, value: number) {
      values.set(this, value);
      queueMicrotask(() => this.dispatchEvent(new Event("scroll")));
    },
  });
  return () => {
    if (saved) Object.defineProperty(HTMLElement.prototype, "scrollTop", saved);
    else Reflect.deleteProperty(HTMLElement.prototype, "scrollTop");
  };
}
