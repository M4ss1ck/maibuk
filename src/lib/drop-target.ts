export interface ListDropTarget {
  id: string;
  placement: "before" | "after";
}

export function dropTargetFromPoint(
  container: HTMLElement,
  clientY: number,
  selector: string,
  idAttribute: string
): ListDropTarget | null {
  const rows = Array.from(container.querySelectorAll<HTMLElement>(selector));
  let nearest: HTMLElement | null = null;
  let nearestDistance = Number.POSITIVE_INFINITY;

  for (const row of rows) {
    const rect = row.getBoundingClientRect();
    if (clientY >= rect.top && clientY <= rect.bottom) {
      const id = row.getAttribute(idAttribute);
      if (!id) continue;
      return {
        id,
        placement: clientY < rect.top + rect.height / 2 ? "before" : "after",
      };
    }
    const distance = clientY < rect.top ? rect.top - clientY : clientY - rect.bottom;
    if (distance < nearestDistance && row.getAttribute(idAttribute)) {
      nearestDistance = distance;
      nearest = row;
    }
  }

  if (!nearest) return null;
  const id = nearest.getAttribute(idAttribute) as string;
  return {
    id,
    placement: clientY < nearest.getBoundingClientRect().top ? "before" : "after",
  };
}
