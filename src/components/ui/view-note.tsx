"use client";

import { useScenario } from "@/lib/context/scenario-context";
import type { VIEW_NOTES } from "@/lib/config/display-labels/view-notes";

type ViewNoteText = (typeof VIEW_NOTES)[keyof typeof VIEW_NOTES];

/** The line of a page or card that doesn't follow the header's View buttons, while Year-end or
 *  YTD is picked, so the button never looks broken. Null in Projected, the view it opens on. */
export function useViewNote(text: ViewNoteText): string | null {
  const { viewMode } = useScenario();
  return viewMode === "projected" ? null : text;
}

export function ViewNote({
  text,
  className = "mb-4",
}: {
  text: ViewNoteText;
  className?: string;
}) {
  const note = useViewNote(text);
  if (note === null) return null;
  return <p className={`text-caption text-faint ${className}`}>{note}</p>;
}
