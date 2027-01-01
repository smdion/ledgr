import type { ReactNode } from "react";
import { ScrollEdges } from "./scroll-edges";

/** A header cell: plain words in text-muted. Add `text-right` for a money column. */
export const TABLE_HEAD_CELL = "text-muted px-3 py-2 font-medium";
/** A body cell's padding; a wide table keeps its own density. */
export const TABLE_CELL = "px-3 py-1.5";
/** A body row: a subtle rule, and surface-secondary under the pointer. */
export const TABLE_ROW = "border-subtle hover:bg-surface-secondary border-t";
/**
 * The first column of a wide table below `md`, inside `ScrollEdges`: it stays
 * put, 88px to 36vw wide, its text wraps, and it casts a shadow once the
 * table has scrolled. The cell gives its own solid background.
 */
export const TABLE_FIXED_CELL =
  "max-md:sticky max-md:left-0 max-md:min-w-[88px] max-md:max-w-[36vw] max-md:whitespace-normal max-md:group-data-scrolled/edges:shadow-[6px_0_6px_-4px_rgb(0_0_0/0.15)]";
/** `TABLE_FIXED_CELL` in a Card: above the cells that scroll under it, on the card's surface. */
export const TABLE_FIXED_CARD = `max-md:z-10 max-md:bg-surface-primary ${TABLE_FIXED_CELL}`;
/** A name in the fixed column: it wraps to at most two lines below `md`. */
export const TABLE_FIXED_NAME = "max-md:line-clamp-2 max-md:break-words";

/**
 * A sentence under a name in the fixed column. Below `md` it runs across the
 * row instead of down the narrow column: the row needs `max-md:align-top`,
 * which keeps its figures on the line above.
 */
export function FixedColumnNote({ children }: { children: ReactNode }) {
  return (
    <span className="block max-md:w-0">
      <span className="block max-md:w-[calc(100vw-5rem)]">{children}</span>
    </span>
  );
}

/** A table's one horizontal scroller, flush in its Card, with the scroll-edge cue. */
export function TableFrame({
  className = "",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <ScrollEdges className={className}>
      <table className="w-full text-xs">{children}</table>
    </ScrollEdges>
  );
}
