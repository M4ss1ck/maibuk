import { expect, type Locator, type Page } from "@playwright/test";

export function scrollTopAround(element: Locator): Promise<number> {
  return element.evaluate((start) => {
    let node: HTMLElement | null = start.parentElement;
    while (node && node.scrollHeight <= node.clientHeight) node = node.parentElement;
    return node?.scrollTop ?? 0;
  });
}

export function pageScrollWidths(
  page: Page
): Promise<{ scrollWidth: number; clientWidth: number }> {
  return page.evaluate(() => {
    const scrolling = document.scrollingElement ?? document.documentElement;
    return { scrollWidth: scrolling.scrollWidth, clientWidth: scrolling.clientWidth };
  });
}

export function queryContainerAround(
  element: Locator
): Promise<{ width: number; isRoot: boolean } | null> {
  return element.evaluate((start) => {
    let node: Element | null = start;
    while (node !== null) {
      const type = getComputedStyle(node).containerType;
      if (type !== "" && type !== "normal") {
        return {
          width: node.getBoundingClientRect().width,
          isRoot: node.hasAttribute("data-plugin-ui"),
        };
      }
      node = node.parentElement;
    }
    return null;
  });
}

export function firstLineCenter(element: Locator): Promise<number> {
  return element.evaluate((target) => {
    const lineHeight = Number.parseFloat(getComputedStyle(target).lineHeight);
    return target.getBoundingClientRect().top + lineHeight / 2;
  });
}

export function boxCenter(element: Locator): Promise<number> {
  return element.evaluate((target) => {
    const box = target.getBoundingClientRect();
    return box.top + box.height / 2;
  });
}

export async function watchForText(page: Page, text: string): Promise<() => Promise<boolean>> {
  const flag = `__sawText${Math.random().toString(36).slice(2)}`;
  await page.evaluate(
    ({ flag, text }) => {
      const record = window as unknown as Record<string, boolean>;
      record[flag] = document.body.textContent?.includes(text) ?? false;
      new MutationObserver(() => {
        if (document.body.textContent?.includes(text)) record[flag] = true;
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    },
    { flag, text }
  );
  return () =>
    page.evaluate((flag) => (window as unknown as Record<string, boolean>)[flag] === true, flag);
}

export function longestAnimationMs(element: Locator): Promise<number> {
  return element.evaluate((target) =>
    Math.max(
      0,
      ...target
        .getAnimations({ subtree: true })
        .map((animation) => Number(animation.effect?.getComputedTiming().duration) || 0)
    )
  );
}

export function runningAnimationCount(element: Locator): Promise<number> {
  return element.evaluate((target) => target.getAnimations({ subtree: true }).length);
}

async function readFocusRing(
  element: Locator
): Promise<{ outlineStyle: string; overhang: number; sides: string[] }> {
  return element.evaluate((el) => {
    const style = getComputedStyle(el);
    const overhang = Number.parseFloat(style.outlineWidth) + Number.parseFloat(style.outlineOffset);
    const box = el.getBoundingClientRect();
    let left = Number.NEGATIVE_INFINITY;
    let top = Number.NEGATIVE_INFINITY;
    let right = Number.POSITIVE_INFINITY;
    let bottom = Number.POSITIVE_INFINITY;
    for (let ancestor = el.parentElement; ancestor; ancestor = ancestor.parentElement) {
      const overflow = getComputedStyle(ancestor);
      if (overflow.overflowX === "visible" && overflow.overflowY === "visible") continue;
      const rect = ancestor.getBoundingClientRect();
      left = Math.max(left, rect.left + ancestor.clientLeft);
      top = Math.max(top, rect.top + ancestor.clientTop);
      right = Math.min(right, rect.left + ancestor.clientLeft + ancestor.clientWidth);
      bottom = Math.min(bottom, rect.top + ancestor.clientTop + ancestor.clientHeight);
    }
    const sides: string[] = [];
    const epsilon = 0.5;
    if (box.left - overhang < left - epsilon) sides.push("left");
    if (box.right + overhang > right + epsilon) sides.push("right");
    if (box.top - overhang < top - epsilon) sides.push("top");
    if (box.bottom + overhang > bottom + epsilon) sides.push("bottom");
    return { outlineStyle: style.outlineStyle, overhang, sides };
  });
}

async function waitForBoxToSettle(element: Locator): Promise<boolean> {
  const page = element.page();
  let previous = "";
  for (let frame = 0; frame < 8; frame += 1) {
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    );
    const box = await element.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return `${rect.left},${rect.top},${rect.width},${rect.height}`;
    });
    if (box === previous) return true;
    previous = box;
  }
  return false;
}

export async function expectFocusRingUnclipped(element: Locator, name: string) {
  if (!(await waitForBoxToSettle(element))) {
    throw new Error(`${name}'s box never settled; cannot judge its focus ring`);
  }
  const ring = await readFocusRing(element);
  expect.soft(ring.outlineStyle, `${name} draws a focus ring`).not.toBe("none");
  expect.soft(ring.overhang, `${name} draws its ring outside its box`).toBeGreaterThan(0);
  expect.soft(ring.sides, `${name}'s focus ring is cut off`).toEqual([]);
}

export async function watchPlaceholderUnderPartial(
  editor: Locator
): Promise<() => Promise<string[]>> {
  const key = `__placeholderUnderPartial${Math.random().toString(36).slice(2)}`;
  await editor.evaluate((root, key) => {
    const seen: string[] = [];
    (window as unknown as Record<string, string[]>)[key] = seen;
    new MutationObserver(() => {
      const line = root.querySelector("p.is-editor-empty:first-child");
      if (line?.querySelector(".dictation-partial")) {
        seen.push(getComputedStyle(line, "::before").content);
      }
    }).observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
  }, key);
  return () =>
    editor.page().evaluate((key) => (window as unknown as Record<string, string[]>)[key], key);
}

export async function stacksAbove(floating: Locator, overlay: Locator): Promise<boolean> {
  const overlayZ = await overlay.evaluate((el) => Number(getComputedStyle(el).zIndex));
  const floatingZ = await floating.evaluate((el) => Number(getComputedStyle(el).zIndex));
  return floatingZ > overlayZ;
}

export function coveredTopEdge(child: Locator): Promise<string | null> {
  return child.evaluate((el) => {
    const target = el as HTMLElement;
    const previous = target.style.pointerEvents;
    target.style.pointerEvents = "auto";
    const box = target.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + 1);
    target.style.pointerEvents = previous;
    return target.contains(hit) ? null : String(hit?.className ?? "nothing");
  });
}

export async function capCenterOffset(
  text: Locator,
  icon: Locator
): Promise<{ offset: number; trimmed: boolean }> {
  const read = (el: Element) => {
    const box = el.getBoundingClientRect();
    return {
      center: box.top + box.height / 2,
      height: box.height,
      lineHeight: Number.parseFloat(getComputedStyle(el).lineHeight),
    };
  };
  const t = await text.evaluate(read);
  const i = await icon.evaluate(read);
  return { offset: Math.abs(t.center - i.center), trimmed: t.height < t.lineHeight };
}

export function hitAtOwnCenter(elements: Locator): Promise<boolean[]> {
  return elements.evaluateAll((nodes) =>
    nodes.map((node) => {
      const box = node.getBoundingClientRect();
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return hit === node || node.contains(hit);
    })
  );
}

export async function croppedText(card: Locator): Promise<string[]> {
  return card.evaluate((root) => {
    const issues: string[] = [];
    const rootBox = root.getBoundingClientRect();
    for (const el of root.querySelectorAll<HTMLElement>("h3, p, span")) {
      if (el.children.length > 0 && el.tagName === "SPAN") continue;
      const box = el.getBoundingClientRect();
      if (box.width === 0) continue;
      const style = getComputedStyle(el);
      const lineHeight = Number.parseFloat(style.lineHeight);
      const clamp = Number.parseInt(style.webkitLineClamp, 10) || Number.POSITIVE_INFINITY;
      const wanted = Math.min(el.scrollHeight, clamp * lineHeight);
      const label = `${el.tagName} "${el.textContent?.slice(0, 24)}"`;
      if (box.height + 0.5 < wanted) issues.push(`${label} shows ${box.height}px of ${wanted}px`);
      if (box.bottom > rootBox.bottom + 0.5) issues.push(`${label} ends below the card`);
      for (let a = el.parentElement; a && a !== root; a = a.parentElement) {
        if (getComputedStyle(a).overflow === "visible") continue;
        if (box.bottom > a.getBoundingClientRect().bottom + 0.5) {
          issues.push(`${label} is clipped by its card`);
          break;
        }
      }
    }
    return issues;
  });
}

export async function boxOf(
  element: Locator
): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await element.boundingBox();
  if (!box) throw new Error(`no layout box for ${element}`);
  return box;
}

export function isCutShort(element: Locator): Promise<boolean> {
  return element.evaluate((target) =>
    [target, ...target.querySelectorAll("*")].some(
      (node) => node.clientWidth > 0 && node.scrollWidth > node.clientWidth
    )
  );
}

export function clippedBy(element: Locator, ring = 2): Promise<string[]> {
  return element.evaluate((target, outset) => {
    const box = target.getBoundingClientRect();
    const clippers: string[] = [];
    for (let node = target.parentElement; node !== null; node = node.parentElement) {
      if (getComputedStyle(node).overflowX !== "visible") {
        const edge = node.getBoundingClientRect();
        if (
          box.left - outset < edge.left ||
          box.right + outset > edge.right ||
          box.top - outset < edge.top ||
          box.bottom + outset > edge.bottom
        ) {
          clippers.push(node.className);
        }
      }
      if (node.getAttribute("role") === "gridcell") break;
    }
    return clippers;
  }, ring);
}
