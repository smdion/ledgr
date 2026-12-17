"use client";

import Link from "next/link";
import { trpc } from "@/lib/trpc";
import { SIMULATION_PRESET_LABELS } from "@/lib/config/display-labels/retirement-projection";
import {
  GROWTH_CHIP_LABELS,
  GROWTH_CHOICE_LABELS,
} from "@/lib/config/display-labels/simulation";
import { GROWTH_CARD_HREF } from "@/lib/config/growth-links";
import { chipCls, labelCls } from "@/components/retirement/assumptions-band";

/** The Profile settings band's chips for a profile's glide path and growth choice, with today's
 *  rate. Read-only: each value links to the profile's growth card, which sets them. */
export function ProfileGrowthChips({
  retirementProfileId,
}: {
  retirementProfileId: number;
}) {
  const { data } = trpc.growthModel.get.useQuery({ retirementProfileId });
  if (!data) return null;
  const nowRate = data.rates.now[data.growth];
  const chips = [
    [GROWTH_CHIP_LABELS.glidePath, SIMULATION_PRESET_LABELS[data.glidePath]],
    [
      GROWTH_CHIP_LABELS.growth,
      `${GROWTH_CHOICE_LABELS[data.growth]} · ${
        nowRate === null
          ? GROWTH_CHIP_LABELS.noRateNow
          : GROWTH_CHIP_LABELS.rateNow(Number(nowRate))
      }`,
    ],
  ] as const;
  return (
    <>
      {chips.map(([label, value]) => (
        <span key={label} className={chipCls}>
          <span className={labelCls}>{label}</span>
          <Link
            href={GROWTH_CARD_HREF}
            title={GROWTH_CHIP_LABELS.setIn}
            className="font-medium hover:underline"
          >
            {value}
          </Link>
        </span>
      ))}
      {data.notes.map((text) => (
        <p key={text} role="note" className="basis-full text-amber-700">
          {text}
        </p>
      ))}
    </>
  );
}
