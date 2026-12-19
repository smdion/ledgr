"use client";

import Link from "next/link";
import type { RouterOutputs } from "@/lib/trpc";
import { SIMULATION_PRESET_KEYS } from "@/lib/constants";
import {
  SIMULATION_PRESET_LABELS,
  glidePathStocksText,
  stocksNowText,
} from "@/lib/config/display-labels/retirement-projection";
import { MIX_CHIP_LABELS } from "@/lib/config/display-labels/simulation";
import { GROWTH_CARD_HREF } from "@/lib/config/growth-links";
import {
  SettingChip,
  chipSelectCls,
} from "@/components/retirement/sections/setting-chip";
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
      className={chipSelectCls}
    >
      {keys.map((key) => (
        <option key={key} value={key}>
          {labels[key]}
        </option>
      ))}
    </select>
  );
}

/** The Profile settings band's Mix chip: the glide path with its stock share today. Editing, it
 *  is a picker of the five mixes, which saves as the profile's growth card does; locked, it is
 *  text. Custom's rows are edited only in the profile. The page reads the growth model. */
export function ProfileGrowthChips({
  retirementProfileId,
  editable,
  growth,
}: {
  retirementProfileId: number;
  /** The band's padlock is open and the user may edit. */
  editable: boolean;
  /** The profile's growth model; while it is the last profile's (a switch), it can't be picked. */
  growth: {
    data: RouterOutputs["growthModel"]["get"] | undefined;
    isPlaceholderData: boolean;
  };
}) {
  const writes = useProfileGrowthWrites(retirementProfileId);
  const { data } = growth;
  if (!data) return null;

  return (
    <>
      <SettingChip label={MIX_CHIP_LABELS.mix} tip={MIX_CHIP_LABELS.tip}>
        {editable ? (
          <>
            <ChipSelect
              label={MIX_CHIP_LABELS.mix}
              value={data.glidePath}
              keys={SIMULATION_PRESET_KEYS}
              labels={SIMULATION_PRESET_LABELS}
              disabled={writes.pending || growth.isPlaceholderData}
              onChange={writes.pick}
            />
            {data.stocksNowPercent !== null && (
              <span>· {stocksNowText(data.stocksNowPercent)}</span>
            )}
          </>
        ) : (
          <span>
            {glidePathStocksText(data.glidePath, data.stocksNowPercent)}
          </span>
        )}
      </SettingChip>
      {editable && (data.glidePath === "custom" || writes.error) && (
        <Link
          href={GROWTH_CARD_HREF}
          className="text-caption text-blue-600 underline"
        >
          {MIX_CHIP_LABELS.editCustom}
        </Link>
      )}
      {editable && writes.error && (
        <p role="alert" className="order-last basis-full text-red-600">
          {writes.error.message}
        </p>
      )}
      {data.notes.map((text) => (
        <p
          key={text}
          role="note"
          className="order-last basis-full text-amber-700"
        >
          {text}
        </p>
      ))}
    </>
  );
}
