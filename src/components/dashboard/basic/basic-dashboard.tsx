"use client";

import { Disclaimer } from "@/components/ui/disclaimer";
import { ViewNote } from "@/components/ui/view-note";
import { VIEW_NOTES } from "@/lib/config/display-labels/view-notes";
import { CardBoundary } from "../utils";
import { WhatToDoNowCard } from "./what-to-do-now-card";
import { WhereYouStandCard } from "./where-you-stand-card";

/** The Dashboard's Basic view: what to do now, and the main answers. Every figure is one the page
 *  it links to shows. */
export function BasicDashboard() {
  return (
    <div className="space-y-3">
      <ViewNote text={VIEW_NOTES.advice} className="" />
      <CardBoundary title="What to Do Now">
        <WhatToDoNowCard />
      </CardBoundary>
      <CardBoundary title="Where You Stand">
        <WhereYouStandCard />
      </CardBoundary>
      <Disclaimer />
    </div>
  );
}
