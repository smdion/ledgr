"use client";

/**
 * Compare Plans: each saved Plan's key numbers side by side, from the Budget and Retirement
 * procedures run with that Plan's profiles (an empty slot uses the active profile of that kind).
 */
import { assessPlan } from "@/lib/pure/retirement/plan-outcome";
import { yearOneWithdrawal } from "@/lib/pure/retirement/withdrawal-reading";
import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Card } from "@/components/ui/card";
import { FieldRow } from "@/components/ui/field-row";
import { HelpTip } from "@/components/ui/help-tip";
import { EngineWarnings } from "@/components/retirement-projection/engine-warnings";
import { socialSecurityMark } from "@/lib/config/display-labels/retirement-projection";
import { SAVINGS_TIPS } from "@/lib/config/display-labels/savings";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/utils/format";
import {
  FIRST_YEAR_WITHDRAWAL_LABEL,
  FIRST_YEAR_WITHDRAWAL_TIP,
} from "@/lib/config/display-labels/withdrawal";
import { planYear, type PlanPerson } from "@/lib/utils/plan-year";
import { isAdmin, useUser } from "@/lib/context/user-context";
import { useConfirmApplyPlan, usePlans } from "@/lib/hooks/use-plans";
import {
  PLAN_PROFILE_KINDS,
  PLAN_PROFILE_KIND_TITLES,
  type PlanProfileIds,
  type PlanProfileKind,
} from "@/lib/config/plans";
import { planProfileIds } from "@/lib/pure/household/plans";
import { usePlanEngineInput } from "@/lib/hooks/use-plan-engine-input";
import { useBudgetProfilesList } from "@/lib/hooks/use-budget-profiles-list";
import { useIntegerSetting } from "@/lib/hooks/use-profile-id-setting";
import { SK_BUDGET_ACTIVE_COLUMN } from "@/lib/constants/settings-keys";

const MAX_COMPARED = 3;

/** One Plan's column. */
function PlanColumn({
  name,
  ids,
  activeIds,
  inUse,
  profileName,
  onApply,
  applying,
}: {
  name: string;
  ids: PlanProfileIds;
  activeIds: PlanProfileIds;
  inUse: boolean;
  profileName: (kind: PlanProfileKind, id: number | null) => string;
  onApply?: () => void;
  applying: boolean;
}) {
  // A Plan stores no budget column: the active one, as its projection below reads.
  const [selectedColumn] = useIntegerSetting(SK_BUDGET_ACTIVE_COLUMN, 0);
  const budget = trpc.budget.computeActiveSummary.useQuery(
    {
      selectedColumn,
      ...(ids.budget != null ? { profileId: ids.budget } : {}),
      selection: { contribution: ids.contribution, salary: ids.salary },
    },
    { enabled: ids.budget != null },
  );
  // The dashboard's projection input, changing only the kinds where this Plan
  // differs from the active profiles. Retirement-budget settings stay as they
  // are; the Plan's Budget profile stands in for the working-years budget.
  const { input: engineInput, ready } = usePlanEngineInput();
  const differs = (k: PlanProfileKind) =>
    ids[k] != null && ids[k] !== activeIds[k];
  const projection = trpc.projection.computeProjection.useQuery(
    {
      ...engineInput,
      selection: {
        ...engineInput.selection,
        ...(differs("contribution") && { contribution: ids.contribution! }),
        ...(differs("salary") && { salary: ids.salary! }),
        ...(differs("retirement") && { retirement: ids.retirement! }),
        ...(differs("budget") && {
          accumulationBudget: { profileId: ids.budget! },
        }),
      },
    },
    { enabled: ready },
  );

  // The union's "no profile" branch carries neither figure. Take-home is the
  // same in every budget column (columns are spending levels).
  const summary =
    budget.data && "netMonthlyIncome" in budget.data ? budget.data : null;
  const takeHome =
    summary?.netMonthlyIncome != null ? summary.netMonthlyIncome * 12 : null;
  const spending = summary?.weightedAnnualTotal ?? null;
  const result = projection.data?.result ?? null;
  // Null when no year spends: the figure is then missing, not $0.
  const yearOne = result && yearOneWithdrawal(result);
  const run = projection.data;
  const lasts =
    run?.result && "perPersonSettings" in run
      ? moneyLasts(run.result, run.perPersonSettings)
      : null;
  const mark =
    run && "perPersonSettings" in run
      ? socialSecurityMark(run.perPersonSettings)
      : null;
  const money = (v: number | null) =>
    v == null ? (budget.isLoading ? "…" : "—") : formatCurrency(v, 0);

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          {name}
          {inUse && <Badge color="blue">In use</Badge>}
        </span>
      }
    >
      <div className="space-y-1.5 text-sm">
        {PLAN_PROFILE_KINDS.map((k) => (
          <FieldRow
            key={k}
            label={
              <span className="text-muted">{PLAN_PROFILE_KIND_TITLES[k]}</span>
            }
          >
            <span>{profileName(k, ids[k])}</span>
          </FieldRow>
        ))}
        <div className="border-subtle my-2 border-t" />
        <FieldRow label="Take-home pay / yr">
          <span className="font-medium">{money(takeHome)}</span>
        </FieldRow>
        <FieldRow label="Budget spending / yr">
          <span>{money(spending)}</span>
        </FieldRow>
        <FieldRow
          label={
            <>
              Left after the budget / yr
              <HelpTip text={SAVINGS_TIPS.planPool} />
            </>
          }
        >
          <span className="font-medium">
            {money(
              takeHome != null && spending != null ? takeHome - spending : null,
            )}
          </span>
        </FieldRow>
        <div className="border-subtle my-2 border-t" />
        <FieldRow
          label={
            <>
              {FIRST_YEAR_WITHDRAWAL_LABEL}
              <HelpTip text={FIRST_YEAR_WITHDRAWAL_TIP} />
            </>
          }
        >
          <span>
            {yearOne
              ? formatCurrency(yearOne.today, 0)
              : projection.isLoading
                ? "…"
                : "—"}
          </span>
        </FieldRow>
        <FieldRow label="Money lasts">
          <span title={lasts?.title}>
            {lasts ? lasts.text : projection.isLoading ? "…" : "—"}
          </span>
        </FieldRow>
        <EngineWarnings warnings={mark ? [mark] : []} />
        {onApply && !inUse && (
          <div className="pt-2 text-right">
            <Button
              variant="secondary"
              size="xs"
              onClick={onApply}
              disabled={applying}
            >
              Apply this Plan
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}

export function ComparePlans() {
  const { plans, activeIds, planInUse, apply } = usePlans();
  const confirmApplyPlan = useConfirmApplyPlan();
  const canApply = isAdmin(useUser());
  const { data: budgetProfiles } = useBudgetProfilesList();
  const { data: contributionProfiles } =
    trpc.contributionProfile.list.useQuery();
  const { data: salaryProfiles } = trpc.salaryProfile.list.useQuery();
  const { data: retirementProfiles } =
    trpc.retirement.retirementProfiles.list.useQuery();
  const lists: Record<
    PlanProfileKind,
    readonly { id: number; name: string }[] | undefined
  > = {
    salary: salaryProfiles,
    contribution: contributionProfiles,
    budget: budgetProfiles,
    retirement: retirementProfiles,
  };
  const profileName = (kind: PlanProfileKind, id: number | null) =>
    lists[kind]?.find((p) => p.id === id)?.name ?? "—";

  const [picked, setPicked] = useState<number[] | null>(null);
  const selected = picked ?? plans.slice(0, MAX_COMPARED).map((p) => p.id);

  if (plans.length === 0)
    return (
      <p className="text-muted text-sm">
        No Plans yet. Pick a profile of each kind in the header, then use the
        Plan menu&apos;s &ldquo;Save these profiles as a new Plan&rdquo;.
      </p>
    );

  const toggle = (id: number) =>
    setPicked(
      selected.includes(id)
        ? selected.filter((x) => x !== id)
        : [...selected, id].slice(-MAX_COMPARED),
    );

  return (
    <div className="space-y-4">
      <p className="text-muted text-sm">
        Each Plan&apos;s numbers, worked out with its own profiles. Pick up to{" "}
        {MAX_COMPARED}.
      </p>
      <div className="flex flex-wrap gap-3">
        {plans.map((p) => (
          <label key={p.id} className="flex items-center gap-1.5 text-sm">
            <Checkbox
              checked={selected.includes(p.id)}
              onChange={() => toggle(p.id)}
            />
            {p.name}
          </label>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {plans
          .filter((p) => selected.includes(p.id))
          .map((p) => {
            const own = planProfileIds(p);
            const ids = Object.fromEntries(
              PLAN_PROFILE_KINDS.map((k) => [k, own[k] ?? activeIds[k]]),
            ) as PlanProfileIds;
            return (
              <PlanColumn
                key={p.id}
                name={p.name}
                ids={ids}
                activeIds={activeIds}
                inUse={p.id === planInUse?.id}
                profileName={profileName}
                onApply={
                  canApply
                    ? async () => {
                        if (await confirmApplyPlan(p))
                          apply.mutate({ id: p.id });
                      }
                    : undefined
                }
                applying={apply.isPending}
              />
            );
          })}
      </div>
    </div>
  );
}

/** How long the money lasts under a plan's projection; a last year shows every person's age
 *  on hover. */
function moneyLasts(
  result: Parameters<typeof assessPlan>[0],
  people: readonly PlanPerson[],
) {
  const outcome = assessPlan(result);
  if (outcome.succeeded) return { text: "through the projection" };
  return {
    text:
      outcome.failureReason === "depleted"
        ? `to ${outcome.failureYear}`
        : `falls short in ${outcome.failureYear}`,
    title: planYear(outcome.failureYear, people).label,
  };
}
