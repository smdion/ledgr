"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Which colour the fade melts into: the card's or the page's. */
export type EdgeSurface = "card" | "page";

const FADE_FROM: Record<EdgeSurface, string> = {
  card: "from-surface-primary",
  page: "from-surface-sunken",
};

/**
 * The scroll-edge cue, shared by tables and tab strips: watches a sideways
 * scroller. `start` is true once it has scrolled from its start, `end`
 * while more is past its right edge.
 */
export function useScrollEdges<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [edges, setEdges] = useState({ start: false, end: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const start = el.scrollLeft > 1;
      const end = el.scrollLeft < el.scrollWidth - el.clientWidth - 1;
      setEdges((was) =>
        was.start === start && was.end === end ? was : { start, end },
      );
    };
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const watcher =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(measure);
    watcher?.observe(el);
    if (el.firstElementChild) watcher?.observe(el.firstElementChild);
    return () => {
      el.removeEventListener("scroll", measure);
      watcher?.disconnect();
    };
  }, []);
  return { ref, ...edges };
}

/** The fades themselves; the parent is `relative` and holds the scroller. Paper doesn't scroll, so
 *  none prints. */
export function EdgeFades({
  start,
  end,
  surface,
  width = "w-7",
}: {
  /** Draw the left fade (tab strips); tables fade only the right side. */
  start: boolean;
  end: boolean;
  surface: EdgeSurface;
  /** w-7 (28px) for tables, w-8 (32px) for tab strips. */
  width?: "w-7" | "w-8";
}) {
  const edge = `pointer-events-none absolute inset-y-0 z-10 print:hidden ${width} ${FADE_FROM[surface]} to-transparent`;
  return (
    <>
      {start && (
        <div aria-hidden="true" className={`${edge} left-0 bg-linear-to-r`} />
      )}
      {end && (
        <div aria-hidden="true" className={`${edge} right-0 bg-linear-to-l`} />
      )}
    </>
  );
}

const FADE_HIDDEN_FROM = { lg: "lg:hidden", xl: "xl:hidden" } as const;

/**
 * A sideways scroller with the cue: the right fade while more is to the
 * right, and `data-scrolled` on the frame once it has moved, which
 * `TABLE_FIXED_CELL`'s shadow reads.
 */
export function ScrollEdges({
  surface = "card",
  fadeBelow,
  className = "",
  children,
}: {
  surface?: EdgeSurface;
  /** Draw the fade below this width only. */
  fadeBelow?: "lg" | "xl";
  className?: string;
  children: ReactNode;
}) {
  const { ref, start, end } = useScrollEdges<HTMLDivElement>();
  return (
    <div
      className="group/edges relative min-w-0"
      data-scrolled={start || undefined}
    >
      <div ref={ref} className={`overflow-x-auto ${className}`}>
        {children}
      </div>
      <div className={fadeBelow && FADE_HIDDEN_FROM[fadeBelow]}>
        <EdgeFades start={false} end={end} surface={surface} />
      </div>
    </div>
  );
}
