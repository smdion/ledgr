"use client";

/** The Profile settings band: the active-profile picker, the shared padlock, and chips that write
 *  straight to the profile's writable columns (no draft, no Save). Non-admins see it locked. */

import type { ReactNode } from "react";
import { trpc } from "@/lib/trpc";
import {
  EditLockToggle,
  EDIT_LOCK_KEYS,
  useEditLock,
} from "@/components/ui/edit-lock-toggle";
import { formatPercent } from "@/lib/utils/format";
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
import { RaiseChip } from "@/components/retirement/sections/raise-control";
import { PersonAgeChip } from "@/components/retirement/sections/person-age-inputs";
import {
  ChipEdit,
  SettingChip,
  chipSelectCls,
} from "@/components/retirement/sections/setting-chip";
import { PROFILE_SETTINGS_TITLE } from "@/lib/config/display-labels/retirement-projection";
import { INITIAL_RATE_LABEL } from "@/lib/config/display-labels";
import { SS_CLAIMING_AGES } from "@/lib/config/social-security";
import type {
  Settings,
  PerPersonSettings,
  UpsertSettingsMutation,
} from "@/components/retirement/sections/types";

type ProfileListEntry = { id: number; name: string };

type Props = {
  settings: Settings;
  perPersonSettings: PerPersonSettings;
  profiles: ProfileListEntry[];
  /** The active Retirement Profile — the one this page shows. */
  activeProfileId: number | null;
  /** Make another profile the active one (admin only — same as the header). */
  onActivate: (id: number) => void;
  admin: boolean;
  /** More chips before the Social Security chips, given the band's editable state and profile. */
  children?: (editable: boolean, profileId: number) => ReactNode;
};

/** Each person's values; the household's own when there is no per-person list. */
const bandPeople = (settings: Settings, perPerson: PerPersonSettings) =>
  perPerson?.length
    ? perPerson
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

/** The Bracket Ceiling: a select while editable, else the rate. */
function CeilingChip({
  settings,
  upsertSettings,
  editable,
}: {
  settings: Settings;
  upsertSettings: UpsertSettingsMutation;
  editable: boolean;
}) {
  const ceiling = rothTargetOf(settings.rothBracketTarget);
  return (
    <SettingChip
      label="Bracket Ceiling"
      tip={
        settings.rothConversionTarget == null
          ? "Fill traditional (pre-tax) withdrawals up to this bracket, then use Roth for the rest. Keeps taxable income in cheaper brackets. Also governs Roth conversions, since you haven't set their own target bracket. Same setting as the Bracket Ceiling on Profiles → Retirement, under Taxes in Retirement."
          : "Fill traditional (pre-tax) withdrawals up to this bracket, then use Roth for the rest. Keeps taxable income in cheaper brackets. Roth conversions use their own target bracket, not this. Both are on Profiles → Retirement, under Taxes in Retirement."
      }
    >
      {editable ? (
        <select
          aria-label="Bracket ceiling"
          value={String(ceiling)}
          onChange={(e) =>
            upsertSettings.mutate(
              buildSettingsPatch(settings, {
                rothBracketTarget: e.target.value,
              }),
            )
          }
          className={chipSelectCls}
        >
          <CeilingOptions saved={ceiling} />
        </select>
      ) : (
        <span>{formatPercent(ceiling, 0)}</span>
      )}
    </SettingChip>
  );
}

export function ProfileSettingsBand({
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
  const people = bandPeople(settings, perPersonSettings);
  const { spendingRule } = runningStrategyConfig(settings.withdrawalStrategy);
  const edit = { settings, upsertSettings, editable };

  return (
    <div className="bg-surface-primary/40 mb-3 rounded-lg border px-3 py-2 print:hidden">
      <div className="mb-2 flex flex-wrap items-center gap-2">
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
        <PersonAgeChip
          label="Retire"
          people={people}
          field="retirementAge"
          onSave={(personId, retirementAge) =>
            upsertPerson.mutate({ profileId, personId, retirementAge })
          }
          isEditable={editable}
        />
        <PersonAgeChip
          label="Through"
          tip="How long your money needs to last. Higher = more safety margin."
          people={people}
          field="endAge"
          onSave={(personId, endAge) =>
            upsertPerson.mutate({ profileId, personId, endAge })
          }
          isEditable={editable}
        />

        <StrategyChip {...edit} />
        <RaiseChip {...edit} />
        {seedsFromBudget(spendingRule) && (
          <PercentChip
            label={INITIAL_RATE_LABEL}
            field="withdrawalRate"
            min={0}
            {...edit}
          />
        )}
        <CeilingChip {...edit} />

        <PercentChip label="Inflation" field="annualInflation" {...edit} />
        {children?.(editable, profileId)}

        {people.map((p) => (
          <SettingChip
            key={p.personId}
            label={people.length > 1 ? `${p.name}'s SS` : "SS Benefit"}
          >
            <ChipEdit
              value={p.socialSecurityMonthly ?? ""}
              onSave={(v) => {
                const n = parseFloat(v);
                if (isNaN(n) || n < 0) return;
                upsertPerson.mutate({
                  profileId,
                  personId: p.personId,
                  socialSecurityMonthly: String(n),
                });
              }}
              formatDisplay={monthlyBenefitLabel}
              type="number"
              isEditable={editable}
            />
          </SettingChip>
        ))}
        <PersonAgeChip
          label="SS Start Age"
          people={people}
          field="ssStartAge"
          onSave={(personId, ssStartAge) =>
            upsertPerson.mutate({ profileId, personId, ssStartAge })
          }
          {...SS_CLAIMING_AGES}
          isEditable={editable}
        />
      </div>
    </div>
  );
}
