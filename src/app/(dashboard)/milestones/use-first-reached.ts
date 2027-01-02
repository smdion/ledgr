"use client";

/**
 * When each milestone was first reached. A visit asks the server to record
 * them only when nothing is recorded yet or the page shows a reached one the
 * record lacks: every write clears the server's caches. A demo-only server
 * refuses every write, so a visit there never asks.
 */
import { useEffect, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { useToday } from "@/lib/hooks/use-today";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { isNewlyReached } from "@/lib/pure/advice/milestone-first-reached";
import type { MilestoneResult } from "@/lib/pure/advice/milestones/milestones";

export function useFirstReached(
  results: readonly Pick<MilestoneResult, "id" | "status">[],
  { isDemoOnly }: { isDemoOnly: boolean },
): (id: string) => { date: string; isNew: boolean } | null {
  const utils = trpc.useUtils();
  const { data } = trpc.milestones.getFirstReached.useQuery();
  const record = trpc.milestones.recordReached.useMutation({
    // It runs by itself on a visit. This hook alone shows the dates here, and Compare years
    // reads them again each time it opens.
    meta: { movesNoFigure: true },
    onSuccess: (next) => {
      if (next) utils.milestones.getFirstReached.setData(undefined, next);
    },
  });
  // undefined: the record is still loading.
  const somethingNew =
    data === null ||
    (data !== undefined &&
      results.some((r) => r.status === "reached" && !(r.id in data.reached)));
  const asked = useRef(false);
  useEffect(() => {
    if (isDemoOnly || asked.current || !somethingNew) return;
    asked.current = true;
    record.mutate();
  }, [isDemoOnly, record, somethingNew]);
  const today = calendarDateOf(useToday());
  return (id) => {
    const date = data?.reached[id];
    // Only a full date: a year comes from the history (the note already
    // says it) and "" was reached before recording began.
    if (!date || date.length !== 10) return null;
    return { date, isNew: isNewlyReached(data, id, today) };
  };
}
