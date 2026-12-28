/**
 * Income section (left column of Projection Assumptions, beside Timeline): Household Salary
 * (read-only), Pre-Retirement Raise, Salary Cap, and the Contribution Profile picker.
 */
"use client";

import { useId } from "react";
import { HelpTip } from "@/components/ui/help-tip";
import { INCOME_TIPS } from "@/lib/config/display-labels/retirement-help";
import { InlineEdit } from "@/components/ui/inline-edit";
import { Tooltip } from "@/components/ui/tooltip";
import { formatCurrency } from "@/lib/utils/format";
import type {
  Settings,
  PerPersonSettings,
  UpsertSettingsMutation,
  ContributionProfileListEntry as ContributionProfile,
  IsEditable,
} from "./types";
import { buildSettingsPatch } from "./settings-patch";
import { raiseRateField, raiseRateLabel } from "./helpers";

type Props = {
  settings: Settings;
  combinedSalary: number | null | undefined;
  /** id/name for every household member, joined against salaryByPerson for the hover
   *  breakdown. Omit (or leave salaryByPerson empty) for a single-person household. */
  people?: { id: number; name: string }[];
  /** personId -> that person's share of combinedSalary. Same aggregate
   *  (totalComp, includes bonus) as combinedSalary itself — the per-person
   *  lines always sum to the displayed total. */
  salaryByPerson?: Record<number, number>;
  /** Per-person settings — present when the household has more than one
   *  person. When set (length > 1), "Pre-Retirement Raise" renders one
   *  control per person instead of a single household control. */
  perPersonSettings?: PerPersonSettings;
  upsertSettings: UpsertSettingsMutation;
  handleSettingPercentUpdate: (field: string, wholePercent: string) => void;
  /** Per-person "Pre-Retirement Raise" writer; `wholePercent` is a whole-number string ("3")
   *  that the handler converts to a decimal. Required when `perPersonSettings` has 2+ entries. */
  handlePerPersonRaiseRate?: (personId: number, wholePercent: string) => void;
  contributionProfiles: ContributionProfile[];
  contributionProfileId: number | null;
  setContributionProfileId: (id: number | null) => void;
  salaryProfiles: { id: number; name: string }[];
  salaryProfileId: number | null;
  setSalaryProfileId: (id: number | null) => void;
  /** The two profile picks: their own permission (`contributionProfile`), behind the padlock. */
  canPickProfiles: boolean;
  isEditable: IsEditable;
};

export function IncomeSection({
  settings,
  perPersonSettings,
  combinedSalary,
  people,
  salaryByPerson,
  upsertSettings,
  handleSettingPercentUpdate,
  handlePerPersonRaiseRate,
  contributionProfiles,
  contributionProfileId,
  setContributionProfileId,
  salaryProfiles,
  salaryProfileId,
  setSalaryProfileId,
  canPickProfiles,
  isEditable,
}: Props) {
  const id = useId();
  return (
    <div>
      <div className="mb-2 flex items-center gap-2">
        <h4 className="text-label text-muted font-semibold tracking-wider uppercase">
          Income
        </h4>
        <div className="flex-1 border-t" />
      </div>
      <div className="grid grid-cols-1 gap-x-4 gap-y-2 text-sm @lg:grid-cols-2">
        <div>
          <span className="text-muted">
            Household Salary
            <HelpTip text={INCOME_TIPS.householdSalary} />
          </span>
          <div className="font-medium">
            {renderHouseholdSalary(combinedSalary, people, salaryByPerson)}
            <span className="text-caption text-faint ml-1 font-normal">
              from jobs
            </span>
          </div>
        </div>
        {perPersonSettings && perPersonSettings.length > 1 ? (
          perPersonSettings.map((ps) => (
            <div key={ps.personId}>
              <span className="text-muted">
                {ps.name}&apos;s Pre-Retirement Raise
                {ps.personId === perPersonSettings[0]!.personId && (
                  <HelpTip text={INCOME_TIPS.personRaise} />
                )}
              </span>
              <div className="font-medium">
                <InlineEdit
                  min={-100}
                  value={raiseRateField(ps.salaryAnnualIncrease)}
                  onSave={(v) => handlePerPersonRaiseRate?.(ps.personId, v)}
                  formatDisplay={raiseRateLabel}
                  type="number"
                  className="text-sm"
                  isEditable={isEditable}
                />
              </div>
            </div>
          ))
        ) : (
          <div>
            <span className="text-muted">
              Pre-Retirement Raise
              <HelpTip text={INCOME_TIPS.raise} />
            </span>
            <div className="font-medium">
              <InlineEdit
                min={-100}
                value={raiseRateField(settings.salaryAnnualIncrease)}
                onSave={(v) =>
                  handleSettingPercentUpdate("salaryAnnualIncrease", v)
                }
                formatDisplay={raiseRateLabel}
                type="number"
                className="text-sm"
                isEditable={isEditable}
              />
            </div>
          </div>
        )}
        <div>
          <span className="text-muted">
            Salary Cap
            <HelpTip text={INCOME_TIPS.salaryCap} />
          </span>
          <div className="font-medium">
            <InlineEdit
              type="dollars"
              value={
                settings.salaryCap ? String(parseFloat(settings.salaryCap)) : ""
              }
              onSave={(v) =>
                upsertSettings.mutate(
                  buildSettingsPatch(settings, { salaryCap: v || null }),
                )
              }
              formatDisplay={(v) => (v ? formatCurrency(Number(v)) : "None")}
              className="text-sm"
              isEditable={isEditable}
            />
          </div>
        </div>
        <ProfilePick
          id={`${id}-salary`}
          label="Salary Profile"
          tip={INCOME_TIPS.salaryProfile}
          profiles={salaryProfiles}
          value={salaryProfileId}
          onPick={setSalaryProfileId}
          enabled={canPickProfiles}
        />
        <ProfilePick
          id={`${id}-contrib`}
          label="Contribution Profile"
          tip={INCOME_TIPS.contributionProfile}
          profiles={contributionProfiles}
          value={contributionProfileId}
          onPick={setContributionProfileId}
          enabled={canPickProfiles}
        />
      </div>
    </div>
  );
}

/** A pick of which Salary or Contribution profile is active. */
function ProfilePick({
  id,
  label,
  tip,
  profiles,
  value,
  onPick,
  enabled,
}: {
  id: string;
  label: string;
  tip: string;
  profiles: { id: number; name: string }[];
  value: number | null;
  onPick: (id: number | null) => void;
  enabled: boolean;
}) {
  return (
    <div>
      <label htmlFor={id} className="text-muted">
        {label}
        <HelpTip text={tip} />
      </label>
      <div className="font-medium">
        <select
          id={id}
          disabled={!enabled}
          className="bg-surface-primary w-full rounded border px-2 py-1 text-sm disabled:cursor-not-allowed disabled:opacity-50"
          value={value ?? ""}
          onChange={(e) =>
            onPick(e.target.value ? Number(e.target.value) : null)
          }
        >
          {profiles.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

/** The household salary, with each person's share on hover. */
function renderHouseholdSalary(
  combinedSalary: Props["combinedSalary"],
  people: Props["people"],
  salaryByPerson: Props["salaryByPerson"],
) {
  const breakdown = (people ?? [])
    .filter((p) => salaryByPerson?.[p.id])
    .map((p) => ({ name: p.name, salary: salaryByPerson![p.id]! }));
  const value = combinedSalary != null ? formatCurrency(combinedSalary) : "—";
  if (breakdown.length < 2) return value;
  return (
    <Tooltip
      lines={breakdown.map((b) => (
        <span key={b.name}>
          {b.name}: {formatCurrency(b.salary)}
        </span>
      ))}
    >
      <span className="decoration-faint cursor-help underline decoration-dotted underline-offset-2">
        {value}
      </span>
    </Tooltip>
  );
}
