"use client";

/** Extra-paycheck routing: the per-job editor (rules, goal splits, growth, month overrides), its
 *  multi-person grid for Savings, and Salary Profile Manager's Savings-vs-Budget toggle (DESIGN.md). */

import React, { useState, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { hasPermission, useUser } from "@/lib/context/user-context";
import { useToday } from "@/lib/hooks/use-today";
import { sumBy } from "@/lib/utils/math";
import Link from "next/link";
import { FieldRow } from "@/components/ui/field-row";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { focusHref } from "@/lib/config/focus-topics";
import type { YearlyGrowth } from "./extra-paycheck-growth";
import { GrowthSettings } from "./extra-paycheck-growth-settings";
import {
  RoutingDestination,
  RuleFormActions,
  RuleFormFields,
  RuleTable,
} from "./extra-paycheck-rules";
import {
  MonthOverrideActions,
  MonthOverrideFields,
  MonthOverrideList,
  NotAssignedMonths,
} from "./extra-paycheck-month-overrides";
import { savedExtraPaycheck } from "@/lib/pure/paycheck/extra-paycheck-pay";
import { extraPaycheckSplits } from "@/lib/pure/paycheck/extra-paycheck-savings";
import {
  getExtraPaycheckMonthKeys,
  isExtraPaycheckBudgetMode,
  type JobDays,
} from "@/lib/pure/paycheck/extra-paycheck-months";
import {
  type FirstCheckEarly,
  payCalendarFrom,
} from "@/lib/pure/paycheck/pay-periods-in-year";
import { monthKey } from "@/lib/utils/date-keys";
import type {
  ExtraPaycheckRule,
  ExtraPaycheckOverride,
  ExtraPaycheckRoutingData,
} from "@/lib/db/schema-pg";

/** Routing lives on the Salary Profile entry: a routing write refreshes `savings.*`, `salaryProfile.*` and `paycheck.*`. */
function invalidateExtraPaycheckConsumers(
  utils: ReturnType<typeof trpc.useUtils>,
) {
  utils.savings.invalidate();
  utils.salaryProfile.invalidate();
  utils.paycheck.invalidate();
}

type Goal = { id: number; name: string };

type JobEntry = JobDays &
  FirstCheckEarly & {
    id: number;
    personId: number;
    personName: string;
    employerName: string;
    /** `null`: no routing snapshot and no entry for this job in the active Salary Profile. */
    payPeriod: string | null;
    anchorPayDate: string | null;
    extraPaycheckRouting: ExtraPaycheckRoutingData | null;
    netPay?: { perCheck: number | null };
  };

type RuleForm = {
  from: string;
  to: string; // empty = open-ended
  splits: { goalId: number; pct: string }[];
};

function emptyForm(): RuleForm {
  return { from: "", to: "", splits: [{ goalId: 0, pct: "100" }] };
}

function ExtraPaycheckJobPanel({
  job,
  goals,
  netPayPerCheck,
  projectionMonthKeys,
  monthDates,
  onSaved,
  canEdit,
}: {
  /** `savings`, every routing write's permission; without it the panel is shown, not changed. */
  canEdit: boolean;
  job: JobEntry;
  goals: Goal[];
  /** The job's net pay per check as a save stores it; null when there is none. */
  netPayPerCheck: number | null;
  projectionMonthKeys: Set<string>;
  monthDates: Date[];
  onSaved: () => void;
}) {
  const utils = trpc.useUtils();
  const saveMutation = trpc.savings.extraPaycheckRouting.save.useMutation({
    onSuccess: () => {
      invalidateExtraPaycheckConsumers(utils);
      onSaved();
    },
  });
  const saveGrowthMutation =
    trpc.savings.extraPaycheckRouting.saveGrowth.useMutation({
      onSuccess: () => invalidateExtraPaycheckConsumers(utils),
    });
  const saveOverrideMutation =
    trpc.savings.extraPaycheckRouting.saveOverride.useMutation({
      onSuccess: () => {
        invalidateExtraPaycheckConsumers(utils);
        setOverrideMonth(null);
        setOverrideForm(null);
        setIsNewOverride(false);
      },
    });
  const setEnabledMutation =
    trpc.savings.extraPaycheckRouting.setEnabled.useMutation({
      onSuccess: () => invalidateExtraPaycheckConsumers(utils),
    });

  const routing = job.extraPaycheckRouting;
  const rules: ExtraPaycheckRule[] = routing?.rules ?? [];
  const overrides: ExtraPaycheckOverride[] = routing?.overrides ?? [];
  const budgetMode = isExtraPaycheckBudgetMode(routing);

  // Growth state is per-person, initialized from persisted routing data.
  const [yearlyGrowth, setYearlyGrowth] = useState<YearlyGrowth>(
    () => (routing?.yearlyGrowth as YearlyGrowth | undefined) ?? {},
  );

  // Base net pay: the stored base, else today's net pay; null when neither exists.
  const baseNetPayDisplay = routing?.baseNetPayPerCheck ?? netPayPerCheck;
  const hasLivePay = netPayPerCheck !== null && netPayPerCheck > 0;
  const thisYear = useToday().getFullYear();
  const baseYearDisplay = routing?.baseYear ?? thisYear;

  // Number of future years visible in the projection (for growth editor rows).
  const projectionYears = useMemo(() => {
    let maxYear = thisYear;
    for (const mk of projectionMonthKeys)
      maxYear = Math.max(maxYear, parseInt(mk.slice(0, 4)));
    return maxYear - thisYear;
  }, [projectionMonthKeys, thisYear]);

  // Valid extra-paycheck months for the override selector
  const extraPaycheckMonthOptions = useMemo(() => {
    if (!job.payPeriod || !job.anchorPayDate || !monthDates.length) return [];
    const keys = getExtraPaycheckMonthKeys(
      payCalendarFrom(job.anchorPayDate, job),
      job.payPeriod,
      monthKey(monthDates[0]!),
      monthDates.length,
      job,
    );
    return keys.map((k) => k.slice(0, 7)); // "YYYY-MM-01" → "YYYY-MM"
  }, [job, monthDates]);

  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [addForm, setAddForm] = useState<RuleForm | null>(null);

  // Override state: which month is open for override editing
  const [overrideMonth, setOverrideMonth] = useState<string | null>(null);
  const [isNewOverride, setIsNewOverride] = useState(false);
  const [overrideForm, setOverrideForm] = useState<
    { goalId: number; pct: string }[] | null
  >(null);

  function openAddOverride() {
    setOverrideForm([{ goalId: 0, pct: "100" }]);
    setOverrideMonth(extraPaycheckMonthOptions[0] ?? "");
    setIsNewOverride(true);
  }

  function openOverride(mk: string) {
    const splits = extraPaycheckSplits({ rules, overrides }, mk);
    setOverrideForm(
      splits?.map((s) => ({ goalId: s.goalId, pct: String(s.pct) })) ?? [
        { goalId: 0, pct: "100" },
      ],
    );
    setOverrideMonth(mk);
    setIsNewOverride(false);
  }

  function saveOverride() {
    if (
      overrideMonth === null ||
      !overrideMonth.match(/^\d{4}-\d{2}$/) ||
      !overrideForm
    )
      return;
    const splits = overrideForm
      .filter((s) => s.goalId > 0 && Number(s.pct) > 0)
      .map((s) => ({ goalId: s.goalId, pct: Number(s.pct) }));
    saveOverrideMutation.mutate({
      jobId: job.id,
      month: overrideMonth,
      splits,
    });
  }

  function deleteOverride(mk: string) {
    saveOverrideMutation.mutate({ jobId: job.id, month: mk, splits: null });
  }

  const overrideSplitTotal = overrideForm
    ? sumBy(overrideForm, (sp) => Number(sp.pct))
    : 0;

  function openAdd() {
    setAddForm(emptyForm());
    setEditingIndex(null);
  }

  function cancelAdd() {
    setAddForm(null);
  }

  function openEdit(index: number) {
    const r = rules[index]!;
    setEditingIndex(index);
    setAddForm({
      from: r.from,
      to: r.to ?? "",
      splits: r.splits.map((s) => ({ goalId: s.goalId, pct: String(s.pct) })),
    });
  }

  function cancelEdit() {
    setEditingIndex(null);
    setAddForm(null);
  }

  function saveForm() {
    if (!addForm) return;
    const splits = addForm.splits
      .filter((s) => s.goalId > 0 && Number(s.pct) > 0)
      .map((s) => ({ goalId: s.goalId, pct: Number(s.pct) }));
    const newRule: ExtraPaycheckRule = {
      from: addForm.from,
      to: addForm.to.trim() || null,
      splits,
    };

    let updated: ExtraPaycheckRule[];
    if (editingIndex !== null) {
      updated = rules.map((r, i) => (i === editingIndex ? newRule : r));
    } else {
      updated = [...rules, newRule].sort((a, b) =>
        a.from.localeCompare(b.from),
      );
    }

    saveMutation.mutate({
      jobId: job.id,
      rules: updated,
      yearlyGrowth,
    });
    setAddForm(null);
    setEditingIndex(null);
  }

  function deleteRule(index: number) {
    const updated = rules.filter((_, i) => i !== index);
    saveMutation.mutate({ jobId: job.id, rules: updated });
  }

  function setFormField<K extends keyof RuleForm>(key: K, val: RuleForm[K]) {
    setAddForm((f) => (f ? { ...f, [key]: val } : f));
  }

  function setSplitGoal(si: number, goalId: number) {
    if (!addForm) return;
    const splits = addForm.splits.map((s, i) =>
      i === si ? { ...s, goalId } : s,
    );
    setAddForm({ ...addForm, splits });
  }

  function setSplitPercent(si: number, pct: string) {
    if (!addForm) return;
    const splits = addForm.splits.map((s, i) => (i === si ? { ...s, pct } : s));
    setAddForm({ ...addForm, splits });
  }

  function addSplit() {
    if (!addForm) return;
    setAddForm({
      ...addForm,
      splits: [...addForm.splits, { goalId: 0, pct: "0" }],
    });
  }

  function removeSplit(si: number) {
    if (!addForm) return;
    setAddForm({
      ...addForm,
      splits: addForm.splits.filter((_, i) => i !== si),
    });
  }

  const splitTotal = addForm
    ? sumBy(addForm.splits, (sp) => Number(sp.pct))
    : 0;
  const formValid =
    addForm &&
    addForm.from.match(/^\d{4}-\d{2}$/) &&
    addForm.splits.every((s) => s.goalId > 0) &&
    Math.abs(splitTotal - 100) < 0.01 &&
    hasLivePay;

  if (job.payPeriod !== "biweekly") {
    return (
      <div className="text-muted py-2 text-xs">
        Extra paycheck routing only applies to biweekly pay schedules.
      </div>
    );
  }
  if (!job.anchorPayDate) {
    return (
      <div className="py-2 text-xs text-amber-600">
        Set &ldquo;A known payday&rdquo; for this job under Profiles → Salary
        Profiles to enable extra paycheck routing.
      </div>
    );
  }

  return (
    <fieldset disabled={!canEdit} className="min-w-0 space-y-4">
      <div className="flex items-center gap-2">
        <RoutingDestination
          rules={rules}
          setEnabledMutation={setEnabledMutation}
          job={job}
          openAdd={openAdd}
          budgetMode={budgetMode}
        />
      </div>

      {budgetMode && rules.length > 0 ? (
        <p className="text-muted text-xs">
          Routing is paused — the extra paycheck stays as regular income instead
          of going to a savings goal. Your configured rules are kept; switch
          back to Savings to resume them. See the Budget page for which months
          to expect it.
        </p>
      ) : (
        <>
          <GrowthSettings
            projectionYears={projectionYears}
            baseNetPay={hasLivePay ? baseNetPayDisplay : null}
            baseYearDisplay={baseYearDisplay}
            yearlyGrowth={yearlyGrowth}
            setYearlyGrowth={setYearlyGrowth}
            routing={routing}
            saveGrowthMutation={saveGrowthMutation}
            job={job}
          />

          <RuleTable
            rules={rules}
            baseNetPayDisplay={baseNetPayDisplay}
            baseYearDisplay={baseYearDisplay}
            yearlyGrowth={yearlyGrowth}
            goals={goals}
            openEdit={openEdit}
            deleteRule={deleteRule}
          />

          {rules.length === 0 && !addForm && (
            <p className="text-muted text-xs">No routing rules yet.</p>
          )}

          {/* Month overrides */}
          <div className="border-subtle/50 space-y-2 border-t pt-3">
            <MonthOverrideList
              overrideMonth={overrideMonth}
              extraPaycheckMonthOptions={extraPaycheckMonthOptions}
              openAddOverride={openAddOverride}
              overrides={overrides}
              goals={goals}
              openOverride={openOverride}
              deleteOverride={deleteOverride}
              saveOverrideMutation={saveOverrideMutation}
            />
            {routing && !budgetMode && overrideMonth === null && (
              <NotAssignedMonths
                months={extraPaycheckMonthOptions
                  .filter((mk) => extraPaycheckSplits(routing, mk) === null)
                  .map((month) => ({
                    month,
                    netPay: savedExtraPaycheck(routing, month, thisYear),
                  }))}
              />
            )}
            {overrideMonth !== null && overrideForm && (
              <div className="border-subtle bg-surface-sunken/50 space-y-2 rounded-md border p-3 text-xs">
                <MonthOverrideFields
                  isNewOverride={isNewOverride}
                  overrideMonth={overrideMonth}
                  setOverrideMonth={setOverrideMonth}
                  extraPaycheckMonthOptions={extraPaycheckMonthOptions}
                  overrides={overrides}
                  overrideForm={overrideForm}
                  goals={goals}
                  setOverrideForm={setOverrideForm}
                  overrideSplitTotal={overrideSplitTotal}
                />
                <MonthOverrideActions
                  saveOverride={saveOverride}
                  overrideMonth={overrideMonth}
                  overrideSplitTotal={overrideSplitTotal}
                  saveOverrideMutation={saveOverrideMutation}
                  overrideForm={overrideForm}
                  setOverrideMonth={setOverrideMonth}
                  setOverrideForm={setOverrideForm}
                  setIsNewOverride={setIsNewOverride}
                />
              </div>
            )}
          </div>

          {/* Add/edit form */}
          {addForm && (
            <div className="border-subtle bg-surface-sunken/50 space-y-3 rounded-md border p-3">
              <RuleFormFields
                editingIndex={editingIndex}
                addForm={addForm}
                setFormField={setFormField}
                setSplitGoal={setSplitGoal}
                goals={goals}
                setSplitPercent={setSplitPercent}
                removeSplit={removeSplit}
                addSplit={addSplit}
                splitTotal={splitTotal}
              />

              <RuleFormActions
                saveForm={saveForm}
                formValid={formValid}
                saveMutation={saveMutation}
                editingIndex={editingIndex}
                cancelEdit={cancelEdit}
                cancelAdd={cancelAdd}
              />
            </div>
          )}

          {!addForm && (
            <button
              onClick={openAdd}
              className="text-label border-surface-strong bg-surface-elevated text-faint hover:text-primary hover:bg-surface-strong rounded border px-2.5 py-1 transition-colors"
            >
              + Add rule
            </button>
          )}
        </>
      )}
    </fieldset>
  );
}

/** Savings page's multi-person routing editor: one ExtraPaycheckJobPanel per job, grouped by person. */
export function ExtraPaycheckRulesEditor({
  goals,
  monthDates,
  layout = "stacked",
}: {
  goals: Goal[];
  monthDates: Date[];
  layout?: "stacked" | "columns";
}) {
  const canEdit = hasPermission(useUser(), "savings");
  // Fresh on each mount: a pay edit on another page refreshes paycheck.* only.
  const query = trpc.savings.extraPaycheckRouting.list.useQuery(
    { withNetPay: true },
    { staleTime: 0 },
  );
  const jobs = query.data;

  const projectionMonthKeys = useMemo(
    () =>
      new Set(
        monthDates.map(
          (d) =>
            `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
        ),
      ),
    [monthDates],
  );

  if (queryPending(query))
    return (
      <QueryBoundary
        query={query}
        what="extra-paycheck routing"
        fallback={<p className="text-muted text-xs">Loading…</p>}
      />
    );
  if (!jobs?.length)
    return <p className="text-muted text-xs">No jobs found.</p>;

  const byPerson = new Map<number, { name: string; jobs: JobEntry[] }>();
  for (const job of jobs) {
    if (!byPerson.has(job.personId)) {
      byPerson.set(job.personId, { name: job.personName, jobs: [] });
    }
    byPerson.get(job.personId)!.jobs.push(job);
  }

  const wrapperCls =
    layout === "columns" ? "grid grid-cols-2 gap-4 items-start" : "space-y-6";

  return (
    <div className={wrapperCls}>
      {Array.from(byPerson.entries()).map(
        ([personId, { name, jobs: personJobs }]) => (
          <div
            key={personId}
            className={
              layout === "columns"
                ? "border-subtle/40 space-y-3 rounded-lg border p-4"
                : undefined
            }
          >
            <h3 className="text-primary text-sm font-semibold">{name}</h3>
            {personJobs.map((job) => (
              <div key={job.id}>
                {personJobs.length > 1 && (
                  <p className="text-caption text-muted mb-1.5">
                    {job.employerName}
                  </p>
                )}
                <ExtraPaycheckJobPanel
                  job={job}
                  goals={goals}
                  netPayPerCheck={job.netPay?.perCheck ?? null}
                  projectionMonthKeys={projectionMonthKeys}
                  monthDates={monthDates}
                  onSaved={() => {}}
                  canEdit={canEdit}
                />
              </div>
            ))}
          </div>
        ),
      )}
    </div>
  );
}

/** Salary Profile Manager's Savings-vs-Budget toggle: whether a job's extra paycheck is diverted
 *  at all. It reads the caller's `routing` rather than querying again. */
const EXTRA_PAYCHECK_OPTIONS = [
  { value: "savings", label: "Savings" },
  { value: "budget", label: "Budget" },
] as const;

export function ExtraPaycheckDestinationToggle({
  jobId,
  routing,
  disabled = false,
}: {
  jobId: number;
  routing: ExtraPaycheckRoutingData | null;
  /** The page is locked: the choice is shown, not changed. */
  disabled?: boolean;
}) {
  const canEdit = hasPermission(useUser(), "savings");
  const utils = trpc.useUtils();
  const setEnabledMutation =
    trpc.savings.extraPaycheckRouting.setEnabled.useMutation({
      onSuccess: () => invalidateExtraPaycheckConsumers(utils),
    });

  const rules = routing?.rules ?? [];
  const budgetMode = isExtraPaycheckBudgetMode(routing);
  const setMode = (toSavings: boolean) =>
    !disabled &&
    rules.length > 0 &&
    setEnabledMutation.mutate({ jobId, enabled: toSavings });

  return (
    <FieldRow
      label={
        <>
          Goes to
          {setEnabledMutation.isPending && (
            <span className="text-caption text-faint">Saving…</span>
          )}
        </>
      }
      hint={
        rules.length === 0 ? (
          <Link
            href={focusHref({ topic: "extraPaychecks" })}
            className="text-blue-600 hover:underline dark:text-blue-400"
          >
            Set up where it goes in Savings
          </Link>
        ) : (
          <Link
            href={focusHref({ topic: "extraPaychecks" })}
            className="text-blue-600 hover:underline dark:text-blue-400"
          >
            Change the split in Savings
          </Link>
        )
      }
    >
      <SegmentedControl
        ariaLabel="Extra paycheck goes to"
        value={budgetMode ? "budget" : "savings"}
        options={EXTRA_PAYCHECK_OPTIONS}
        onChange={(v) => setMode(v === "savings")}
        disabled={disabled || !canEdit || rules.length === 0}
      />
    </FieldRow>
  );
}
