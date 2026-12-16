"use client";

import Link from "next/link";
import { trpc } from "@/lib/trpc";
import { SIMULATION_PRESET_LABELS } from "@/lib/config/display-labels/retirement-projection";
import { GROWTH_CHOICE_LABELS } from "@/lib/config/display-labels/simulation";
import { GROWTH_CARD_HREF } from "@/lib/config/growth-links";
import { formatPercent } from "@/lib/utils/format";

/** The Projection's read-only line for a profile's growth: its glide path, growth choice and
 *  today's rate, with an Edit link to its Retirement profile, which also holds any set-aside mix. */
export function ProfileGrowthLine({
  retirementProfileId,
}: {
  retirementProfileId: number;
}) {
  const { data } = trpc.growthModel.get.useQuery({ retirementProfileId });
  const { data: kept } = trpc.growthModel.getSetAside.useQuery();
  if (!data) return null;
  const nowRate = data.rates.now[data.growth];
  return (
    <section
      aria-label="Growth and glide path"
      className="text-caption text-muted mb-4 space-y-1 print:hidden"
    >
      {data.notes.map((text) => (
        <p key={text} role="note" className="text-amber-700">
          {text}
        </p>
      ))}
      <p>
        Glide path: {SIMULATION_PRESET_LABELS[data.glidePath]} · Growth:{" "}
        {GROWTH_CHOICE_LABELS[data.growth]} ·{" "}
        {nowRate === null
          ? "no growth rate at your age"
          : `${formatPercent(Number(nowRate), 1)} now`}{" "}
        <Link href={GROWTH_CARD_HREF} className="text-blue-600 underline">
          Edit
        </Link>
      </p>
      {(kept?.setAside.length ?? 0) > 0 && (
        <p>
          A saved mix is waiting in your retirement profile.{" "}
          <Link href={GROWTH_CARD_HREF} className="text-blue-600 underline">
            Open it
          </Link>
        </p>
      )}
    </section>
  );
}
