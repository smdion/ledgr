"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { Card } from "@/components/ui/card";
import { fromMilestoneOf } from "@/components/recommendations/from-milestone";
import { RecommendationRow } from "@/components/recommendations/recommendation-row";
import { useRecommendations } from "@/lib/hooks/use-recommendations";
import { STATUS_COLORS } from "@/lib/utils/colors";
import { CardQueryBoundary, queryPending } from "../utils";

const TITLE = "What to Do Now";
/** The most urgent recommendations shown; the header's link counts the rest. */
const SHOWN = 3;

/** The recommendations marked "now", as the Recommendations page ranks them. */
export function WhatToDoNowCard() {
  const advice = useRecommendations();
  if (queryPending(advice))
    return <CardQueryBoundary title={TITLE} query={advice} />;

  const urgent = advice.recommendations.filter((r) => r.urgency === "now");
  const soon = advice.recommendations.length - urgent.length;
  const more = urgent.length - SHOWN;
  const counts = [
    ...(more > 0 ? [`${more} more now`] : []),
    ...(soon > 0 ? [`${soon} for soon`] : []),
  ].join(", ");
  const link = (
    <Link
      href="/recommendations"
      className="text-caption whitespace-nowrap text-blue-600 hover:underline"
    >
      {counts ? `${counts} → Recommendations` : "Recommendations →"}
    </Link>
  );

  if (urgent.length === 0)
    return (
      <Card>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-secondary flex items-center gap-2 text-sm">
            <Check
              aria-hidden="true"
              className={`h-4 w-4 shrink-0 ${STATUS_COLORS.green.text}`}
            />
            No urgent recommendations.
          </h2>
          {link}
        </div>
      </Card>
    );

  const fromOf = fromMilestoneOf(advice.results);
  return (
    <Card title={TITLE} titleAs="h2" headerRight={link}>
      {urgent.slice(0, SHOWN).map((r) => (
        <RecommendationRow
          key={r.id}
          recommendation={r}
          fromMilestone={fromOf(r)}
        />
      ))}
    </Card>
  );
}
