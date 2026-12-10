const NO_RELEASE = () => {};

const ALWAYS_VISIBLE = ["data-live-announcer", "data-react-aria-top-layer"];

function bodyChildOf(element: Element): Element | null {
  let node: Element = element;
  while (node.parentElement && node.parentElement !== document.body) {
    node = node.parentElement;
  }
  return node.parentElement === document.body ? node : null;
}

function isAlwaysVisible(element: Element): boolean {
  return ALWAYS_VISIBLE.some((attribute) => element.hasAttribute(attribute));
}

function isHideable(element: Element): element is HTMLElement {
  return (
    element instanceof HTMLElement &&
    !isAlwaysVisible(element) &&
    !(element instanceof HTMLScriptElement) &&
    !(element instanceof HTMLStyleElement) &&
    !(element instanceof HTMLLinkElement)
  );
}

const ALWAYS_VISIBLE_SELECTOR = ALWAYS_VISIBLE.map((attribute) => `[${attribute}]`).join(",");

function collectTargets(container: Element, portal: Element, targets: HTMLElement[]): void {
  for (const child of Array.from(container.children)) {
    if (child.contains(portal) || !isHideable(child)) continue;
    if (child.querySelector(ALWAYS_VISIBLE_SELECTOR)) {
      collectTargets(child, portal, targets);
    } else {
      targets.push(child);
    }
  }
}

const claims = new WeakMap<HTMLElement, number>();
const claimedByUs = new WeakSet<HTMLElement>();

function claim(element: HTMLElement): void {
  const count = claims.get(element) ?? 0;
  if (count === 0 && element.getAttribute("aria-hidden") !== "true") {
    element.setAttribute("aria-hidden", "true");
    claimedByUs.add(element);
  }
  claims.set(element, count + 1);
}

function release(element: HTMLElement): void {
  const count = claims.get(element) ?? 0;
  if (count > 1) {
    claims.set(element, count - 1);
    return;
  }
  claims.delete(element);
  if (claimedByUs.has(element)) {
    claimedByUs.delete(element);
    element.removeAttribute("aria-hidden");
  }
}

export function hideOutsidePortal(portal: Element | null): () => void {
  if (!portal || typeof document === "undefined") return NO_RELEASE;
  if (!bodyChildOf(portal)) return NO_RELEASE;

  const targets: HTMLElement[] = [];
  collectTargets(document.body, portal, targets);
  if (targets.length === 0) return NO_RELEASE;

  for (const target of targets) claim(target);

  let released = false;
  return () => {
    if (released) return;
    released = true;
    for (const target of targets) release(target);
  };
}
