"use client";

import { skipToken } from "@tanstack/react-query";
import { trpc } from "@/lib/trpc";
import { SIMULATION_PRESET_LABELS } from "@/lib/config/display-labels/retirement-projection";
import { GROWTH_CHOICE_LABELS } from "@/lib/config/display-labels/simulation";
import { GROWTH_CARD_HREF } from "@/lib/config/growth-links";

/** One read-only line naming a profile's glide path and growth choice, with an Edit link to
 *  the Retirement profile's growth card, which sets them: "Moderate glide path · fixed rates". */
export function GrowthChoiceLine({
  retirementProfileId,
}: {
  retirementProfileId: number | null;
}) {
  const { data } = trpc.growthModel.get.useQuery(
    retirementProfileId === null ? skipToken : { retirementProfileId },
  );
  if (!data) return null;
  return (
    <span className="text-caption text-muted basis-full">
      {SIMULATION_PRESET_LABELS[data.glidePath]} glide path ·{" "}
      {GROWTH_CHOICE_LABELS[data.growth].toLowerCase()}{" "}
      <a href={GROWTH_CARD_HREF} className="text-blue-600 underline">
        Edit
      </a>
    </span>
  );
}
