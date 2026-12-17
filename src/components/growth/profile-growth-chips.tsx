"use client";

import Link from "next/link";
import { trpc } from "@/lib/trpc";
import { SIMULATION_PRESET_KEYS } from "@/lib/constants";
import { GROWTH_CHOICES } from "@/lib/constants/growth-choice";
import { SIMULATION_PRESET_LABELS } from "@/lib/config/display-labels/retirement-projection";
import {
  GROWTH_CHIP_LABELS,
  GROWTH_CHOICE_LABELS,
  growthChipText,
} from "@/lib/config/display-labels/simulation";
import { GROWTH_CARD_HREF } from "@/lib/config/growth-links";
import { HelpTip } from "@/components/ui/help-tip";
import { chipCls, labelCls } from "@/components/retirement/assumptions-band";
import { useProfileGrowthWrites } from "./use-profile-growth-writes";

/** A chip's picker over a closed set of keys, in the band's select look. */
function ChipSelect<K extends string>({
  label,
  value,
  keys,
  labels,
  disabled,
  onChange,
}: {
  label: string;
  value: K;
  keys: readonly K[];
  labels: Record<K, string>;
  disabled: boolean;
  onChange: (key: K) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => {
        const key = keys.find((k) => k === e.target.value);
        if (key !== undefined) onChange(key);
      }}
      className="text-caption bg-transparent font-medium"
    >
      {keys.map((key) => (
        <option key={key} value={key}>
          {labels[key]}
        </option>
      ))}
    </select>
  );
}

/** The Profile settings band's Growth chip: the growth choice with the glide path and today's
 *  rate. Editing, it holds both pickers, which save as the profile's growth card does; locked,
 *  it is text. Custom's rows are edited only in the profile. */
export function ProfileGrowthChips({
  retirementProfileId,
  editable,
}: {
  retirementProfileId: number;
  /** The band's padlock is open and the user may edit. */
  editable: boolean;
}) {
  const { data } = trpc.growthModel.get.useQuery({ retirementProfileId });
  const writes = useProfileGrowthWrites(retirementProfileId);
  if (!data) return null;
  const nowRate = data.rates.now[data.growth];
  const rateText =
    nowRate === null
      ? GROWTH_CHIP_LABELS.noRateNow
      : GROWTH_CHIP_LABELS.rateNow(Number(nowRate));
  const fixed = data.growth === "table";
  const glidePicker = (
    <ChipSelect
      label={GROWTH_CHIP_LABELS.glidePath}
      value={data.glidePath}
      keys={SIMULATION_PRESET_KEYS}
      labels={SIMULATION_PRESET_LABELS}
      disabled={writes.pending}
      onChange={writes.pick}
    />
  );

  return (
    <>
      <span className={chipCls}>
        <span className={labelCls}>
          {GROWTH_CHIP_LABELS.growth}
          <HelpTip text={GROWTH_CHIP_LABELS.tip} />
        </span>
        {editable ? (
          <>
            <ChipSelect
              label={GROWTH_CHIP_LABELS.growth}
              value={data.growth}
              keys={GROWTH_CHOICES}
              labels={GROWTH_CHOICE_LABELS}
              disabled={writes.pending}
              onChange={writes.setGrowth}
            />
            {!fixed && glidePicker}
            <span>· {rateText}</span>
            {fixed && <span>· {GROWTH_CHIP_LABELS.swings}</span>}
            {fixed && glidePicker}
          </>
        ) : (
          <span className="font-medium">
            {growthChipText(
              data.growth,
              SIMULATION_PRESET_LABELS[data.glidePath],
              rateText,
            )}
          </span>
        )}
      </span>
      {editable && (data.glidePath === "custom" || writes.error) && (
        <Link
          href={GROWTH_CARD_HREF}
          className="text-caption text-blue-600 underline"
        >
          {GROWTH_CHIP_LABELS.editCustom}
        </Link>
      )}
      {editable && writes.error && (
        <p role="alert" className="basis-full text-red-600">
          {writes.error.message}
        </p>
      )}
      {data.notes.map((text) => (
        <p key={text} role="note" className="basis-full text-amber-700">
          {text}
        </p>
      ))}
    </>
  );
}
