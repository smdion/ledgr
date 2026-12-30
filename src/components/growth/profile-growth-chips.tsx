"use client";

import Link from "next/link";
import type { RouterOutputs } from "@/lib/trpc";
import { SIMULATION_PRESET_KEYS } from "@/lib/constants";
import {
  SIMULATION_PRESET_LABELS,
  pickHasNoMixOfItsOwn,
} from "@/lib/config/display-labels/glide-path-names";
import {
  GROWTH_CHIP_LABELS,
  RETURNS_PICK_LABELS,
  glidePathStocksText,
  isEditedOnCard,
  stocksNowText,
} from "@/lib/config/display-labels/growth-picks";
import { NO_GROWTH_CHOICE_LABEL } from "@/lib/config/display-labels/growth-choice";
import { RETURN_SOURCES } from "@/lib/constants/return-source";
import { GROWTH_CARD_HREF } from "@/lib/config/growth-links";
import { SettingChip, chipSelectCls } from "@/components/ui/setting-chip";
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
  /** Null: not chosen yet, which the picker says and can't be chosen. */
  value: K | null;
  keys: readonly K[];
  labels: Record<K, string>;
  disabled: boolean;
  onChange: (key: K) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value ?? ""}
      disabled={disabled}
      onChange={(e) => {
        const key = keys.find((k) => k === e.target.value);
        if (key !== undefined) onChange(key);
      }}
      className={chipSelectCls}
    >
      {value === null && (
        <option value="" disabled>
          {NO_GROWTH_CHOICE_LABEL}
        </option>
      )}
      {keys.map((key) => (
        <option key={key} value={key}>
          {labels[key]}
        </option>
      ))}
    </select>
  );
}

/** The Profile settings band's Growth choice and Returns chips: the choice with its stock share
 *  today, and where its returns come from. Editing, each is a picker that saves as the profile's growth
 *  card does; locked, text. Custom's rows and the typed rates are edited only in the profile. */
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
  // A refused pick (its rows aren't saved) is set up on the card; so are Custom's and the typed rows.
  const cardLink = !editable
    ? null
    : writes.error
      ? GROWTH_CHIP_LABELS.openCard
      : isEditedOnCard(data.growthChoice)
        ? GROWTH_CHIP_LABELS.edit[data.growthChoice]
        : null;

  return (
    <>
      <SettingChip
        label={GROWTH_CHIP_LABELS.label}
        tip={GROWTH_CHIP_LABELS.tip}
      >
        {editable ? (
          <>
            <ChipSelect
              label={GROWTH_CHIP_LABELS.label}
              value={data.growthChoice}
              keys={SIMULATION_PRESET_KEYS}
              labels={SIMULATION_PRESET_LABELS}
              disabled={writes.pending || growth.isPlaceholderData}
              onChange={writes.pick}
            />
            {data.stocksNowPercent !== null &&
              data.growthChoice !== null &&
              !pickHasNoMixOfItsOwn(data.growthChoice) && (
                <span>· {stocksNowText(data.stocksNowPercent)}</span>
              )}
          </>
        ) : (
          <span>
            {data.growthChoice === null
              ? NO_GROWTH_CHOICE_LABEL
              : glidePathStocksText(data.growthChoice, data.stocksNowPercent)}
          </span>
        )}
      </SettingChip>
      <SettingChip
        label={RETURNS_PICK_LABELS.returns}
        tip={RETURNS_PICK_LABELS.tip}
      >
        {editable ? (
          <ChipSelect
            label={RETURNS_PICK_LABELS.returns}
            value={data.returns.source}
            keys={RETURN_SOURCES}
            labels={RETURNS_PICK_LABELS.sources}
            disabled={
              writes.pending ||
              growth.isPlaceholderData ||
              data.returns.unusedBecause !== null
            }
            onChange={writes.pickReturns}
          />
        ) : (
          <span>{RETURNS_PICK_LABELS.sources[data.returns.source]}</span>
        )}
        {data.returns.unusedBecause && (
          <span className="text-muted">
            · {RETURNS_PICK_LABELS.unusedBecause[data.returns.unusedBecause]}
          </span>
        )}
      </SettingChip>
      {cardLink && (
        <Link
          href={GROWTH_CARD_HREF}
          className="text-caption text-blue-600 underline"
        >
          {cardLink}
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
