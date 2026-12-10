export function topmostLayer(doc: Document = document): HTMLElement {
  const modals = [...doc.querySelectorAll<HTMLElement>('[aria-modal="true"]')];
  for (let index = modals.length - 1; index >= 0; index -= 1) {
    const candidate = modals[index];
    if (candidate.closest("[inert]") === null) return candidate;
  }
  return doc.body;
}

export function isOutsideLayer(element: Element): boolean {
  return element.closest("[inert]") !== null || element.closest('[aria-hidden="true"]') !== null;
}
