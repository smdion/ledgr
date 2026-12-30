"use client";

import { useEffect, type ReactNode } from "react";
import { moveChoice, rovingTabIndex } from "./arrow-keys";
import { EdgeFades, useScrollEdges, type EdgeSurface } from "./scroll-edges";

/**
 * One tab strip's classes: `list` for the strip, `tab` plus `on` or `off` for
 * a tab. `scrolls`: the strip scrolls sideways and gets the scroll-edge fades.
 * `vertical`: the strip is a column, so Up and Down move too.
 */
const LOOKS = {
  /** The tabs of a page or a card. The caller draws the rule under the row. */
  underline: {
    list: "flex gap-1 overflow-x-auto",
    tab: "border-b-2 px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors",
    on: "border-blue-600 text-blue-600",
    off: "text-muted hover:text-secondary hover:border-strong border-transparent",
    scrolls: true,
  },
  /** A Settings tab's sections: a row on phones, a column from md. */
  side: {
    list: "flex gap-1 overflow-x-auto md:flex-col",
    tab: "flex items-center gap-2 rounded-md px-3 py-2 text-left text-sm whitespace-nowrap transition-colors",
    on: "bg-solid-accent text-on-solid",
    off: "text-secondary hover:bg-surface-elevated",
    vertical: true,
    scrolls: true,
  },
  /** A choice of view: the scenario bar's view mode, the tax-data editors' years. */
  tray: {
    list: "bg-surface-elevated flex rounded-md p-0.5",
    tab: "text-label rounded px-2.5 py-1.5 transition-colors",
    on: "bg-surface-primary text-primary shadow-sm",
    off: "text-muted hover:text-secondary",
  },
} as const;

export type TabsLook = keyof typeof LOOKS;

/** The classes a look gives its strip and a tab; tests compare them. */
export function tabsClasses(look: TabsLook, selected: boolean) {
  const l = LOOKS[look];
  return { list: l.list, tab: `${l.tab} ${selected ? l.on : l.off}` };
}

const tabId = (id: string, value: string | number) => `${id}-tab-${value}`;
const panelId = (id: string) => `${id}-panel`;

/**
 * Props for the element that holds the chosen tab's content, when the page
 * has one such element: it becomes the strip's `tabpanel`.
 */
export function tabPanelProps(id: string, value: string | number) {
  return {
    role: "tabpanel",
    id: panelId(id),
    "aria-labelledby": tabId(id, value),
  } as const;
}

/**
 * A strip of tabs: one is chosen; arrow keys, Home and End move the choice,
 * and Tab reaches only the chosen tab. Give `id` when the content sits in
 * one element that takes `tabPanelProps(id, value)`.
 */
export function Tabs<T extends string | number>({
  look,
  value,
  onChange,
  tabs,
  ariaLabel,
  ariaLabelledBy,
  id,
  fullWidthBelowSm = false,
  surface = "page",
}: {
  look: TabsLook;
  value: T;
  onChange: (value: T) => void;
  /** `ariaLabel`: the tab's name, when its label is shorter on phones. */
  tabs: readonly {
    value: T;
    label: ReactNode;
    title?: string;
    ariaLabel?: string;
  }[];
  ariaLabel?: string;
  ariaLabelledBy?: string;
  id?: string;
  /** Below `sm` the strip fills its row and the tabs share it equally. */
  fullWidthBelowSm?: boolean;
  /** What a scrolling strip sits on, which its fades melt into. */
  surface?: EdgeSurface;
}) {
  const fill = fullWidthBelowSm
    ? { list: " max-sm:w-full", tab: " max-sm:flex-1" }
    : { list: "", tab: "" };
  const values = tabs.map((t) => t.value);
  const chosen = values.indexOf(value);
  const vertical = "vertical" in LOOKS[look];
  const { ref: stripRef, start, end } = useScrollEdges<HTMLDivElement>();
  const scrolls = "scrolls" in LOOKS[look];
  useEffect(() => {
    if (scrolls) revealChosenTab(stripRef.current);
  }, [scrolls, value, stripRef]);
  const strip = (
    <div
      ref={stripRef}
      role="tablist"
      aria-orientation={vertical ? "vertical" : undefined}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      className={LOOKS[look].list + fill.list}
    >
      {tabs.map((t, i) => {
        const selected = t.value === value;
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            id={id === undefined ? undefined : tabId(id, t.value)}
            aria-selected={selected}
            aria-controls={
              id !== undefined && selected ? panelId(id) : undefined
            }
            tabIndex={rovingTabIndex(chosen, i)}
            title={t.title}
            aria-label={t.ariaLabel}
            onClick={() => onChange(t.value)}
            onKeyDown={(e) => moveChoice(e, values, i, onChange, { vertical })}
            className={tabsClasses(look, selected).tab + fill.tab}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
  if (!scrolls) return strip;
  return (
    <div className="relative max-w-full min-w-0">
      {strip}
      <EdgeFades start={start} end={end} surface={surface} width="w-8" />
    </div>
  );
}

/** Scrolls a strip sideways so its chosen tab is in full view. */
function revealChosenTab(strip: HTMLElement | null) {
  const tab = strip?.querySelector<HTMLElement>('[aria-selected="true"]');
  if (!strip || !tab) return;
  const left = tab.offsetLeft - strip.offsetLeft;
  const right = left + tab.offsetWidth;
  if (left < strip.scrollLeft) strip.scrollLeft = left;
  else if (right > strip.scrollLeft + strip.clientWidth)
    strip.scrollLeft = right - strip.clientWidth;
}
