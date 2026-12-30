"use client";

/** Profile/column/override selectors for current + relocation budgets, plus
 *  contribution profile selectors. Stateless — all state flows via props.
 */

import { useId, type ChangeEvent } from "react";
import { HelpTip } from "@/components/ui/help-tip";
import { Badge } from "@/components/ui/badge";
import { StoredDataNotes } from "@/components/ui/stored-data-notes";
import { formatCurrency, currencyOrDash } from "@/lib/utils/format";
import {
  INCOMPLETE_CONTRIBUTIONS_TIP,
  RELOCATION_PICKER_TIPS,
} from "@/lib/config/display-labels/relocation";
import { clampBudgetColumn } from "@/lib/pure/budget/item-amount";
import type { RelocationScenarios, ContributionProfileListItem } from "./types";

type Props = {
  scenarios: RelocationScenarios;

  // Current budget
  effectiveCurrentProfileId: number;
  setRelocCurrentProfileId: (id: number) => void;
  relocCurrentCol: number;
  /** Null: not picked, so the arm's default column applies. */
  setRelocCurrentCol: (col: number | null) => void;
  relocCurrentOverride: string;
  setRelocCurrentOverride: (value: string) => void;

  // Target (relocation) budget
  effectiveTargetProfileId: number;
  setRelocTargetProfileId: (id: number) => void;
  relocTargetCol: number;
  setRelocTargetCol: (col: number | null) => void;
  relocTargetOverride: string;
  setRelocTargetOverride: (value: string) => void;

  // Contribution profile pickers
  contributionProfiles: ContributionProfileListItem[];
  effectiveCurrentContributionProfileId: number | null;
  setRelocCurrentContributionProfileId: (id: number) => void;
  effectiveTargetContributionProfileId: number | null;
  setRelocTargetContributionProfileId: (id: number) => void;
};

/** Today's choice and the move's, side by side; on a phone the move's sits below. */
const PAIR_GRID =
  "grid items-start gap-4 text-sm max-sm:gap-2 sm:grid-cols-[1fr_auto_1fr]";
/** The arrow between the two; on a phone it points down. */
const PAIR_ARROW =
  "text-faint self-center max-sm:rotate-90 max-sm:justify-self-center sm:pt-6";

/** A Custom monthly amount's change handler: it refuses a negative amount, as the save does. */
function customAmountChange(setValue: (value: string) => void) {
  return (e: ChangeEvent<HTMLInputElement>) => {
    if (Number(e.target.value) >= 0) setValue(e.target.value);
  };
}

export function RelocationBudgetSelectors({
  scenarios: { current, relocation },
  effectiveCurrentProfileId,
  setRelocCurrentProfileId,
  relocCurrentCol,
  setRelocCurrentCol,
  relocCurrentOverride,
  setRelocCurrentOverride,
  effectiveTargetProfileId,
  setRelocTargetProfileId,
  relocTargetCol,
  setRelocTargetCol,
  relocTargetOverride,
  setRelocTargetOverride,
  contributionProfiles,
  effectiveCurrentContributionProfileId,
  setRelocCurrentContributionProfileId,
  effectiveTargetContributionProfileId,
  setRelocTargetContributionProfileId,
}: Props) {
  const currentProf = current.budgetProfiles.find(
    (p) => p.id === effectiveCurrentProfileId,
  );
  const targetProf = relocation.budgetProfiles.find(
    (p) => p.id === effectiveTargetProfileId,
  );
  const currentMonths = currentProf?.columnMonths ?? null;
  const targetMonths = targetProf?.columnMonths ?? null;
  const currentWeighted = currentProf?.weightedAnnualTotal ?? null;
  const targetWeighted = targetProf?.weightedAnnualTotal ?? null;
  const id = useId();

  return (
    <>
      {/* Profile + Column selectors */}
      <div className={PAIR_GRID}>
        {/* Current Budget */}
        <div>
          <label htmlFor={`${id}-current`} className="text-muted mb-1 block">
            Current Budget
            <HelpTip text={RELOCATION_PICKER_TIPS.currentBudget} />
          </label>
          <div className="flex flex-col gap-1">
            <select
              id={`${id}-current`}
              className="rounded border px-2 py-1 text-sm"
              value={effectiveCurrentProfileId}
              onChange={(e) => {
                setRelocCurrentProfileId(Number(e.target.value));
                setRelocCurrentCol(null);
              }}
            >
              {current.budgetProfiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            {currentMonths ? (
              <Badge color="amber" size="sm" case="normal">
                Weighted: {formatCurrency((currentWeighted ?? 0) / 12)}/mo
                <span className="text-caption text-faint ml-1">
                  (
                  {currentMonths
                    .map(
                      (m, i) =>
                        `${m}mo ${(currentProf?.columnLabels ?? [])[i] ?? ""}`,
                    )
                    .join(" +")}
                  )
                </span>
              </Badge>
            ) : (currentProf?.columnLabels ?? []).length >= 2 ? (
              <select
                aria-label="Current budget column"
                className="rounded border px-2 py-1 text-sm"
                value={clampBudgetColumn(currentProf, relocCurrentCol)}
                onChange={(e) => setRelocCurrentCol(Number(e.target.value))}
              >
                {(currentProf?.columnLabels ?? []).map((label, i) => (
                  <option key={label} value={i}>
                    {label} (
                    {formatCurrency((currentProf?.columnTotals ?? [])[i] ?? 0)}
                    /mo)
                  </option>
                ))}
              </select>
            ) : null}
            {/* Override */}
            <div className="flex items-center gap-1">
              <span className="text-caption text-faint">Custom:</span>
              <input
                aria-label="Current budget custom monthly amount"
                type="number"
                className="w-24 rounded border px-2 py-0.5 text-xs"
                placeholder="$/mo"
                value={relocCurrentOverride}
                onChange={customAmountChange(setRelocCurrentOverride)}
              />
              {relocCurrentOverride && (
                <button
                  className="text-caption text-red-400 hover:text-red-600"
                  onClick={() => setRelocCurrentOverride("")}
                >
                  clear
                </button>
              )}
            </div>
          </div>
        </div>

        <div className={PAIR_ARROW}>→</div>

        {/* Relocation Budget */}
        <div>
          <label htmlFor={`${id}-relocation`} className="text-muted mb-1 block">
            Relocation Budget
            <HelpTip text={RELOCATION_PICKER_TIPS.relocationBudget} />
          </label>
          <div className="flex flex-col gap-1">
            <select
              id={`${id}-relocation`}
              className="rounded border px-2 py-1 text-sm"
              value={effectiveTargetProfileId}
              onChange={(e) => {
                setRelocTargetProfileId(Number(e.target.value));
                setRelocTargetCol(null);
              }}
            >
              {relocation.budgetProfiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            {targetMonths ? (
              <Badge color="amber" size="sm" case="normal">
                Weighted: {formatCurrency((targetWeighted ?? 0) / 12)}/mo
                <span className="text-caption text-faint ml-1">
                  (
                  {targetMonths
                    .map(
                      (m, i) =>
                        `${m}mo ${(targetProf?.columnLabels ?? [])[i] ?? ""}`,
                    )
                    .join(" +")}
                  )
                </span>
              </Badge>
            ) : (targetProf?.columnLabels ?? []).length >= 2 ? (
              <select
                aria-label="Relocation budget column"
                className="rounded border px-2 py-1 text-sm"
                value={clampBudgetColumn(targetProf, relocTargetCol)}
                onChange={(e) => setRelocTargetCol(Number(e.target.value))}
              >
                {(targetProf?.columnLabels ?? []).map((label, i) => (
                  <option key={label} value={i}>
                    {label} (
                    {formatCurrency((targetProf?.columnTotals ?? [])[i] ?? 0)}
                    /mo)
                  </option>
                ))}
              </select>
            ) : null}
            {/* Override */}
            <div className="flex items-center gap-1">
              <span className="text-caption text-faint">Custom:</span>
              <input
                aria-label="Relocation budget custom monthly amount"
                type="number"
                className="w-24 rounded border px-2 py-0.5 text-xs"
                placeholder="$/mo"
                value={relocTargetOverride}
                onChange={customAmountChange(setRelocTargetOverride)}
              />
              {relocTargetOverride && (
                <button
                  className="text-caption text-red-400 hover:text-red-600"
                  onClick={() => setRelocTargetOverride("")}
                >
                  clear
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Contribution profile selectors */}
      {contributionProfiles.length > 0 && (
        <div className={PAIR_GRID}>
          <div>
            <label
              htmlFor={`${id}-current-contrib`}
              className="text-muted mb-1 block"
            >
              Current Contributions
              <HelpTip text={RELOCATION_PICKER_TIPS.currentContributions} />
            </label>
            <select
              id={`${id}-current-contrib`}
              className="w-full rounded border px-2 py-1 text-sm"
              value={effectiveCurrentContributionProfileId ?? ""}
              onChange={(e) =>
                setRelocCurrentContributionProfileId(Number(e.target.value))
              }
            >
              {contributionProfiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <div className="text-caption text-faint mt-1 flex flex-wrap gap-x-3">
              <span>
                Salary: {currencyOrDash(current.contributions.combinedSalary)}
              </span>
              <span>
                Contributions:{" "}
                {formatCurrency(current.contributions.annualContributions)}
                /yr
              </span>
              <span>
                Match: {formatCurrency(current.contributions.employerMatch)}
                /yr
              </span>
              {current.contributions.incompleteAccountIds.length > 0 && (
                <span
                  className="rounded bg-amber-50 px-0.5 font-semibold text-amber-700"
                  title={INCOMPLETE_CONTRIBUTIONS_TIP}
                >
                  Incomplete
                </span>
              )}
              <StoredDataNotes
                notes={current.contributions.notes}
                className="mt-1 basis-full"
              />
            </div>
          </div>
          <div className={PAIR_ARROW}>→</div>
          <div>
            <label
              htmlFor={`${id}-relocation-contrib`}
              className="text-muted mb-1 block"
            >
              Relocation Contributions
              <HelpTip text={RELOCATION_PICKER_TIPS.relocationContributions} />
            </label>
            <select
              id={`${id}-relocation-contrib`}
              className="w-full rounded border px-2 py-1 text-sm"
              value={effectiveTargetContributionProfileId ?? ""}
              onChange={(e) =>
                setRelocTargetContributionProfileId(Number(e.target.value))
              }
            >
              {contributionProfiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <div className="text-caption text-faint mt-1 flex flex-wrap gap-x-3">
              <span>
                Salary:{" "}
                {currencyOrDash(relocation.contributions.combinedSalary)}
              </span>
              <span>
                Contributions:{" "}
                {formatCurrency(relocation.contributions.annualContributions)}
                /yr
              </span>
              <span>
                Match: {formatCurrency(relocation.contributions.employerMatch)}
                /yr
              </span>
              {relocation.contributions.incompleteAccountIds.length > 0 && (
                <span
                  className="rounded bg-amber-50 px-0.5 font-semibold text-amber-700"
                  title={INCOMPLETE_CONTRIBUTIONS_TIP}
                >
                  Incomplete
                </span>
              )}
              <StoredDataNotes
                notes={relocation.contributions.notes}
                className="mt-1 basis-full"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
