import {
  ArrowDownAZ,
  ArrowDownNarrowWide,
  ArrowDownWideNarrow,
  ArrowDownZA,
  CalendarArrowDown,
  CalendarArrowUp,
  History,
  ListOrdered,
  type LucideIcon,
} from "lucide-react";
import type { SortSelectOption } from "@/components/ui/SortSelect";
import type { GallerySort } from "@/features/gallery";

type GallerySortLabelKey = `gallery.sort.${GallerySort}`;

function iconFor(sort: GallerySort): LucideIcon {
  if (sort === "opened-desc") return History;
  if (sort.startsWith("title-") || sort.startsWith("book-")) {
    return sort.endsWith("-asc") ? ArrowDownAZ : ArrowDownZA;
  }
  if (sort.startsWith("date-")) return sort.endsWith("-asc") ? CalendarArrowUp : CalendarArrowDown;
  if (sort.startsWith("status-")) return ListOrdered;
  return sort.endsWith("-asc") ? ArrowDownNarrowWide : ArrowDownWideNarrow;
}

export function gallerySortOptions<S extends GallerySort>(
  t: (key: GallerySortLabelKey) => string,
  sorts: readonly S[]
): SortSelectOption<S>[] {
  return sorts.map((value) => ({
    value,
    label: t(`gallery.sort.${value}`),
    icon: iconFor(value),
  }));
}
