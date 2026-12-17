"use client";

/** The Profile settings band: the active-profile picker, the shared padlock, and chips that write
 *  straight to the profile's writable columns (no draft, no Save). Non-admins see it locked. */

import { useState, type ReactNode } from "react";
import { trpc } from "@/lib/trpc";
import { HelpTip } from "@/components/ui/help-tip";
import { InlineEdit } from "@/components/ui/inline-edit";
import {
  EditLockToggle,
  EDIT_LOCK_KEYS,
  useEditLock,
} from "@/components/ui/edit-lock-toggle";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { runningStrategyConfig } from "@/lib/config/stored-withdrawal-strategy";
import { seedsFromBudget } from "@/lib/config/withdrawal-strategies";
import { StrategyChip } from "@/components/retirement/sections/strategy-picker";
import { buildSettingsPatch } from "@/components/retirement/sections/settings-patch";
import { CeilingOptions } from "@/components/retirement/sections/rate-options";
import {
  monthlyBenefitLabel,
  rothTargetOf,
} from "@/components/retirement/sections/helpers";
import { PercentChip } from "@/components/retirement/sections/percent-chip";
import { RaiseControl } from "@/components/retirement/sections/raise-control";
import { PersonAgeInputs } from "@/components/retirement/sections/person-age-inputs";
import {
  PROFILE_SETTINGS_TITLE,
  RAISE_WORDS,
  SOCIAL_SECURITY_NOT_SET,
} from "@/lib/config/display-labels/retirement-projection";
import { SS_CLAIMING_AGES } from "@/lib/config/social-security";
import type {
  Settings,
  PerPersonSettings,
  UpsertSettingsMutation,
} from "@/components/retirement/sections/types";

type ProfileListEntry = { id: number; name: string };

/** The collapsed SS chip's amount: dollars, or "Not set" when none is stored. */
const collapsedBenefit = (v: string | null) =>
  v == null ? SOCIAL_SECURITY_NOT_SET : formatCurrency(Number(v));

type Props = {
  settings: Settings;
  perPersonSettings: PerPersonSettings;
  profiles: ProfileListEntry[];
  /** The active Retirement Profile — the one this page shows. */
  activeProfileId: number | null;
  /** Make another profile the active one (admin only — same as the header). */
  onActivate: (id: number) => void;
  admin: boolean;
  /** More chips before the Social Security chip, given the band's editable state and profile. */
  children?: (editable: boolean, profileId: number) => ReactNode;
};

/** The band's chip styles, for its own chips and the ones a page adds. */
export const chipCls =
  "inline-flex items-center gap-1 rounded-md border border-subtle bg-surface-primary/60 px-2 py-1 text-caption";
export const labelCls = "text-faint";

export function AssumptionsBand({
  settings,
  perPersonSettings,
  profiles,
  activeProfileId,
  onActivate,
  admin,
  children,
}: Props) {
  const utils = trpc.useUtils();
  const [locked, toggleLock] = useEditLock(EDIT_LOCK_KEYS.profileEditLocked);
  const editable = admin && !locked;
  const [strategyExpanded, setStrategyExpanded] = useState(false);

  const invalidate = () => {
    utils.retirement.invalidate();
    utils.projection.invalidate();
  };
  const upsertSettingsRaw =
    trpc.retirement.retirementSettings.upsert.useMutation({
      onSuccess: invalidate,
    });
  // tRPC infers the strategy enum union and omits null from optional strategy fields;
  // buildSettingsPatch mirrors the raw DB shape (string / string|null), as in retirement-profile-tab.tsx.
  const upsertSettings = upsertSettingsRaw as unknown as UpsertSettingsMutation; // eslint-disable-line no-restricted-syntax
  const upsertPerson =
    trpc.retirement.retirementProfilePeople.upsertPerson.useMutation({
      onSuccess: invalidate,
    });

  if (settings.profileId == null) return null;
  const profileId = settings.profileId;
  // Each person's values; the household's own when there is no per-person list.
  const people = perPersonSettings?.length
    ? perPersonSettings
    : [
        {
          personId: settings.personId,
          name: "",
          retirementAge: settings.ownRetirementAge,
          endAge: settings.ownEndAge,
          ssStartAge: settings.ssStartAge,
          socialSecurityMonthly: settings.socialSecurityMonthly,
        },
      ];
  const { spendingRule } = runningStrategyConfig(settings.withdrawalStrategy);
  const isMultiPerson = perPersonSettings && perPersonSettings.length > 1;

  return (
    <div className="bg-surface-primary/40 mb-3 rounded-lg border px-3 py-2 print:hidden">
      <div className="mb-1.5 flex flex-wrap items-center gap-2">
        <span className="text-label text-muted font-semibold tracking-wider uppercase">
          {PROFILE_SETTINGS_TITLE}
        </span>
        {profiles.length > 1 && admin ? (
          <select
            className="bg-surface-primary rounded border px-1.5 py-0.5 text-xs"
            value={activeProfileId ?? ""}
            onChange={(e) => onActivate(Number(e.target.value))}
            aria-label="Active retirement profile"
            title="Makes this the active Retirement profile everywhere"
          >
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        ) : (
          <span className="text-xs font-medium">
            {profiles.find((p) => p.id === profileId)?.name ??
              "Current Retirement"}
          </span>
        )}
        <div className="flex-1" />
        <EditLockToggle
          locked={locked}
          onToggle={toggleLock}
          disabled={!admin}
        />
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {/* Retirement age(s) */}
        <span className={chipCls}>
          <span className={labelCls}>Retire</span>
          <PersonAgeInputs
            people={people}
            field="retirementAge"
            onSave={(personId, retirementAge) =>
              upsertPerson.mutate({ profileId, personId, retirementAge })
            }
            labelCls={labelCls}
            className="text-caption"
            isEditable={editable}
          />
        </span>

        <span className={chipCls}>
          <span className={labelCls}>
            Through
            <HelpTip text="How long your money needs to last. Higher = more safety margin." />
          </span>
          <PersonAgeInputs
            people={people}
            field="endAge"
            onSave={(personId, endAge) =>
              upsertPerson.mutate({ profileId, personId, endAge })
            }
            labelCls={labelCls}
            className="text-caption"
            isEditable={editable}
          />
        </span>

        <PercentChip
          chipCls={chipCls}
          labelCls={labelCls}
          label="Inflation"
          field="annualInflation"
          settings={settings}
          upsertSettings={upsertSettings}
          editable={editable}
        />

        {seedsFromBudget(spendingRule) && (
          <PercentChip
            chipCls={chipCls}
            labelCls={labelCls}
            label={
              spendingRule.yearOne === "budget"
                ? "Withdrawal Rate"
                : "Initial Rate"
            }
            field="withdrawalRate"
            settings={settings}
            upsertSettings={upsertSettings}
            editable={editable}
          />
        )}

        {spendingRule.laterYears === "raise" && (
          <span className={chipCls}>
            <span className={labelCls}>{RAISE_WORDS.spending}</span>
            <RaiseControl
              settings={settings}
              upsertSettings={upsertSettings}
              editable={editable}
              className="text-caption"
            />
          </span>
        )}

        <StrategyChip
          chipCls={chipCls}
          labelCls={labelCls}
          settings={settings}
          upsertSettings={upsertSettings}
          editable={editable}
        />

        <span className={chipCls}>
          <span className={labelCls}>
            Bracket Ceiling
            <HelpTip
              text={
                settings.rothConversionTarget == null
                  ? "Fill traditional (pre-tax) withdrawals up to this bracket, then use Roth for the rest. Keeps taxable income in cheaper brackets. Also governs Roth conversions, since you haven't set a separate Conversion Target on the Taxes tab. Same setting as the Taxes tab's Bracket Ceiling."
                  : "Fill traditional (pre-tax) withdrawals up to this bracket, then use Roth for the rest. Keeps taxable income in cheaper brackets. Roth conversions use their own separate Conversion Target (set on the Taxes tab), not this. Same setting as the Taxes tab's Bracket Ceiling."
              }
            />
          </span>
          {editable ? (
            <select
              aria-label="Bracket ceiling"
              value={String(rothTargetOf(settings.rothBracketTarget))}
              onChange={(e) =>
                upsertSettings.mutate(
                  buildSettingsPatch(settings, {
                    rothBracketTarget: e.target.value,
                  }),
                )
              }
              className="text-caption bg-transparent"
            >
              <CeilingOptions
                saved={rothTargetOf(settings.rothBracketTarget)}
              />
            </select>
          ) : (
            <span className="font-medium">
              {formatPercent(rothTargetOf(settings.rothBracketTarget), 0)}
            </span>
          )}
        </span>

        {children?.(editable, profileId)}
        <button
          type="button"
          onClick={() => setStrategyExpanded((v) => !v)}
          className={`${chipCls} hover:bg-surface-elevated`}
        >
          SS{" "}
          {isMultiPerson
            ? "(per person)"
            : collapsedBenefit(people[0]!.socialSecurityMonthly)}
          {strategyExpanded ? " ▲" : " ▼"}
        </button>
      </div>

      {strategyExpanded && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 border-t pt-1.5">
          {people.map((ps) => (
            <span key={ps.personId} className={chipCls}>
              <span className={labelCls}>
                {isMultiPerson ? `${ps.name}'s SS` : "SS Benefit"}
              </span>
              <InlineEdit
                value={ps.socialSecurityMonthly ?? ""}
                onSave={(v) => {
                  const n = parseFloat(v);
                  if (isNaN(n) || n < 0) return;
                  upsertPerson.mutate({
                    profileId,
                    personId: ps.personId,
                    socialSecurityMonthly: String(n),
                  });
                }}
                formatDisplay={monthlyBenefitLabel}
                parseInput={(v) => v.replace(/[^0-9.]/g, "")}
                type="number"
                className="text-caption"
                isEditable={editable}
              />
            </span>
          ))}
          <span className={chipCls}>
            <span className={labelCls}>SS Start Age</span>
            <PersonAgeInputs
              people={people}
              field="ssStartAge"
              onSave={(personId, ssStartAge) =>
                upsertPerson.mutate({ profileId, personId, ssStartAge })
              }
              {...SS_CLAIMING_AGES}
              labelCls={labelCls}
              className="text-caption"
              isEditable={editable}
            />
          </span>
        </div>
      )}
    </div>
  );
}
