"use client";

/**
 * Liabilities ▸ Other debts: every non-mortgage debt with rate, payment and payoff estimate,
 * paid-off debts below. Balances are as entered, never moved forward; the unitemized figure
 * and mapped credit cards show alongside (summed in server/services/debts/other-liabilities.ts).
 */
import { useState, type InputHTMLAttributes } from "react";
import { trpc } from "@/lib/trpc";
import { RATE_8_6, percentForForm, rateToStore } from "@/lib/utils/match-rate";
import { useUser, isAdmin } from "@/lib/context/user-context";
import { Card } from "@/components/ui/card";
import { Button, IconButton } from "@/components/ui/button";
import { CellButton } from "@/components/ui/cell-button";
import { Callout } from "@/components/ui/callout";
import { confirm } from "@/components/ui/confirm-dialog";
import { TextAction } from "@/components/ui/text-action";
import { FormField, FormInput, FormSelect } from "@/components/forms";
import {
  formatCurrency,
  formatDate,
  formatPercent,
  ownerDisplayName,
} from "@/lib/utils/format";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { useToday } from "@/lib/hooks/use-today";
import { DEBT_KIND_CONFIG } from "@/lib/config/debts";
import { readDebtKind } from "@/lib/config/stored-debt-kind";
import { DEBT_KIND_VALUES, type DebtKind } from "@/lib/config/enum-values";
import { JOINT_OWNER_LABEL } from "@/lib/config/display-labels/owners";
import { OtherDebtsSummary } from "./other-debts-summary";

type Draft = {
  name: string;
  kind: DebtKind;
  ownerPersonId: string;
  balance: string;
  balanceAsOf: string;
  ratePercent: string;
  monthlyPayment: string;
  originalAmount: string;
  purchasePrice: string;
  termMonths: string;
  openedDate: string;
  paidOffDate: string;
  notes: string;
};
const blank = (today: string): Draft => ({
  name: "",
  kind: "student_loan",
  ownerPersonId: "",
  balance: "",
  balanceAsOf: today,
  ratePercent: "",
  monthlyPayment: "",
  originalAmount: "",
  purchasePrice: "",
  termMonths: "",
  openedDate: "",
  paidOffDate: "",
  notes: "",
});

const monthLabel = (ym: string) => formatDate(`${ym}-01`, "short");

export function DebtsCard() {
  const admin = isAdmin(useUser());
  const utils = trpc.useUtils();
  const { data: debts } = trpc.debts.list.useQuery();
  const { data: summary } = trpc.debts.computeSummary.useQuery();
  const { data: people } = trpc.people.list.useQuery();
  const done = () => {
    utils.debts.invalidate();
    utils.netWorth.invalidate();
    utils.milestones.invalidate();
  };
  const create = trpc.debts.create.useMutation({ onSuccess: done });
  const update = trpc.debts.update.useMutation({ onSuccess: done });
  const markPaidOff = trpc.debts.markPaidOff.useMutation({ onSuccess: done });
  const remove = trpc.debts.delete.useMutation({ onSuccess: done });

  const [editing, setEditing] = useState<number | "new" | null>(null);
  const today = calendarDateOf(useToday());
  const [draft, setDraft] = useState<Draft>(() => blank(today));
  const [showPaid, setShowPaid] = useState(false);
  const set = (k: keyof Draft) => (v: string) =>
    setDraft((d) => ({ ...d, [k]: v }));
  const open = debts?.filter((d) => d.open) ?? [];
  const paid = debts?.filter((d) => !d.open) ?? [];
  const ownerName = (id: number | null) =>
    people || id == null ? ownerDisplayName(id, people ?? []) : "—";
  const save = () => {
    const toNum = (v: string) => (v.trim() === "" ? null : v.trim());
    const rate =
      draft.ratePercent.trim() === ""
        ? null
        : rateToStore(draft.ratePercent, RATE_8_6);
    const fields = {
      name: draft.name.trim(),
      kind: draft.kind,
      ownerPersonId: draft.ownerPersonId ? Number(draft.ownerPersonId) : null,
      balance: draft.balance.trim() || "0",
      balanceAsOf: draft.balanceAsOf,
      interestRate: rate,
      monthlyPayment: toNum(draft.monthlyPayment),
      originalAmount: toNum(draft.originalAmount),
      purchasePrice: toNum(draft.purchasePrice),
      termMonths:
        draft.termMonths.trim() === ""
          ? null
          : Math.round(Number(draft.termMonths)),
      openedDate: draft.openedDate || null,
      paidOffDate: draft.paidOffDate || null,
      notes: draft.notes.trim() || null,
    };
    const after = { onSuccess: () => setEditing(null) };
    if (editing === "new") create.mutate(fields, after);
    else if (editing !== null) update.mutate({ id: editing, ...fields }, after);
  };
  const startEdit = (d: NonNullable<typeof debts>[number]) => {
    setEditing(d.id);
    setDraft({
      name: d.name,
      kind: d.kind,
      ownerPersonId: d.ownerPersonId ? String(d.ownerPersonId) : "",
      balance: String(d.balance),
      balanceAsOf: d.balanceAsOf,
      ratePercent:
        d.interestRate == null ? "" : percentForForm(d.interestRate, RATE_8_6),
      monthlyPayment: d.monthlyPayment == null ? "" : String(d.monthlyPayment),
      originalAmount: d.originalAmount == null ? "" : String(d.originalAmount),
      purchasePrice: d.purchasePrice == null ? "" : String(d.purchasePrice),
      termMonths: d.termMonths == null ? "" : String(d.termMonths),
      openedDate: d.openedDate ?? "",
      paidOffDate: d.paidOffDate ?? "",
      notes: d.notes ?? "",
    });
  };
  const error = create.error ?? update.error;
  const editingPulled =
    typeof editing === "number" &&
    debts?.find((d) => d.id === editing)?.apiBalance != null;

  const money = { type: "number", min: 0, step: "0.01" } as const;
  const field = (
    label: string,
    key: keyof Draft,
    props: InputHTMLAttributes<HTMLInputElement> = {},
    help?: string,
  ) => (
    <FormField label={label} help={help}>
      <FormInput
        value={draft[key]}
        onChange={(e) => set(key)(e.target.value)}
        {...props}
      />
    </FormField>
  );
  const form = (
    <div className="bg-surface-sunken mb-3 grid gap-2 rounded p-3 text-sm sm:grid-cols-3">
      {field("Name", "name", { placeholder: "e.g. Nelnet" })}
      <FormField label="Kind">
        <FormSelect
          value={draft.kind}
          onChange={(e) => set("kind")(e.target.value)}
        >
          {DEBT_KIND_VALUES.map((k) => (
            <option key={k} value={k}>
              {DEBT_KIND_CONFIG[k].label}
            </option>
          ))}
        </FormSelect>
      </FormField>
      <FormField label="Owner">
        <FormSelect
          value={draft.ownerPersonId}
          onChange={(e) => set("ownerPersonId")(e.target.value)}
        >
          <option value="">{JOINT_OWNER_LABEL}</option>
          {people?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </FormSelect>
      </FormField>
      {field(
        "Balance",
        "balance",
        money,
        editingPulled
          ? "Synced from your budget — this one is used only if that mapping is removed."
          : undefined,
      )}
      {field("Balance as of", "balanceAsOf", { type: "date" })}
      {field("Interest rate (%)", "ratePercent", {
        ...money,
        max: 99,
        placeholder: "e.g. 6.5",
      })}
      {field("You pay each month", "monthlyPayment", money)}
      {field("Original amount", "originalAmount", money)}
      {field("Purchase price (what a car loan bought)", "purchasePrice", money)}
      {field("Term (months)", "termMonths", {
        type: "number",
        min: 1,
        step: "1",
      })}
      {field("Opened", "openedDate", { type: "date" })}
      {field("Paid off (leave empty if still owed)", "paidOffDate", {
        type: "date",
      })}
      <div className="sm:col-span-2">{field("Notes", "notes")}</div>
      {draft.kind === "credit_card" && (summary?.creditCardMapped ?? 0) > 0 && (
        <Callout tone="warn" className="sm:col-span-3">
          Credit-card balances already come from your budget. List a card here
          only for a balance you carry month to month, and only if it isn&apos;t
          one of those mapped cards — otherwise it&apos;s counted twice.
        </Callout>
      )}
      {error && (
        <p className="text-xs text-red-600 sm:col-span-3">{error.message}</p>
      )}
      <div className="flex gap-2 sm:col-span-3">
        <Button
          variant="primary"
          size="sm"
          disabled={!draft.name.trim() || create.isPending || update.isPending}
          onClick={save}
        >
          Save
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setEditing(null)}>
          Cancel
        </Button>
        {typeof editing === "number" && (
          <Button
            variant="danger-ghost"
            size="sm"
            className="ml-auto"
            onClick={async () => {
              if (
                await confirm(
                  `Delete ${draft.name}? Mark it paid off instead to keep it as history.`,
                  "Delete debt",
                )
              )
                remove.mutate(
                  { id: editing },
                  { onSuccess: () => setEditing(null) },
                );
            }}
          >
            Delete
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <Card
      title="Other debts"
      headerRight={
        admin && editing === null ? (
          <Button
            variant="secondary"
            size="xs"
            onClick={() => {
              setDraft(blank(today));
              setEditing("new");
            }}
          >
            + Add debt
          </Button>
        ) : null
      }
    >
      {editing === "new" && form}
      {open.length === 0 && editing !== "new" ? (
        <p className="text-faint text-sm">
          No debts listed. Add student or car loans, cards you carry a balance
          on, and other debts — with a rate and what you pay each month, Ledgr
          judges them against Money Guy&apos;s high-interest line and estimates
          when they&apos;re paid off.
        </p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-faint text-left text-xs">
              <th className="py-1 font-medium">Debt</th>
              <th className="py-1 text-right font-medium">Balance</th>
              <th className="py-1 text-right font-medium">Rate</th>
              <th className="py-1 text-right font-medium">Per month</th>
              <th className="py-1 text-right font-medium">Paid off</th>
            </tr>
          </thead>
          <tbody>
            {open.map((d) =>
              editing === d.id ? (
                <tr key={d.id}>
                  <td colSpan={5}>{form}</td>
                </tr>
              ) : (
                <tr
                  key={d.id}
                  className={`border-subtle border-t ${admin ? "hover:bg-surface-sunken cursor-pointer" : ""}`}
                  onClick={() => admin && startEdit(d)}
                >
                  <td className="py-1.5">
                    <CellButton enabled={admin}>
                      {d.name}
                      <span className="text-faint ml-1.5 text-xs">
                        {readDebtKind(d.kind).label} ·{" "}
                        {ownerName(d.ownerPersonId)}
                      </span>
                    </CellButton>
                  </td>
                  <td className="py-1.5 text-right tabular-nums">
                    {formatCurrency(d.currentBalance)}
                    <div className="text-faint text-[10px]">
                      {d.apiBalance != null ? "synced from budget " : "as of "}
                      {formatDate(d.currentBalanceAsOf, "medium")}
                    </div>
                  </td>
                  <td className="py-1.5 text-right tabular-nums">
                    {d.interestRate == null
                      ? "—"
                      : formatPercent(d.interestRate, 2)}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">
                    {d.monthlyPayment == null
                      ? "—"
                      : formatCurrency(d.monthlyPayment)}
                  </td>
                  <td className="py-1.5 text-right">
                    {d.never ? (
                      <span
                        className="text-amber-600"
                        title="The payment doesn't cover the interest"
                      >
                        never
                      </span>
                    ) : d.stale ? (
                      <span
                        className="text-amber-600"
                        title="The estimate has passed but the debt is still open — update the balance"
                      >
                        update balance
                      </span>
                    ) : d.payoffMonth ? (
                      monthLabel(d.payoffMonth)
                    ) : (
                      <span className="text-faint">—</span>
                    )}
                    {admin && (
                      <IconButton
                        size="xs"
                        className="ml-2"
                        aria-label={`Mark ${d.name} paid off today`}
                        onClick={async (e) => {
                          e.stopPropagation();
                          if (
                            await confirm(
                              `Mark ${d.name} paid off today?`,
                              "Mark paid off",
                            )
                          )
                            markPaidOff.mutate({ id: d.id, date: today });
                        }}
                      >
                        ✓
                      </IconButton>
                    )}
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      )}

      {summary && <OtherDebtsSummary summary={summary} />}

      {paid.length > 0 && (
        <div className="mt-3 border-t pt-2">
          <TextAction tone="muted" onClick={() => setShowPaid(!showPaid)}>
            {paid.length} paid off {showPaid ? "▾" : "▸"}
          </TextAction>
          {showPaid && (
            <ul className="mt-1 space-y-1 text-xs">
              {paid.map((d) =>
                editing === d.id ? (
                  <li key={d.id}>{form}</li>
                ) : (
                  <li
                    key={d.id}
                    className="text-muted flex items-center justify-between"
                  >
                    <span>
                      {d.name}
                      <span className="text-faint ml-1.5">
                        {readDebtKind(d.kind).label}
                        {d.originalAmount != null &&
                          ` · ${formatCurrency(d.originalAmount)}`}
                      </span>
                    </span>
                    <span>
                      paid off{" "}
                      {d.paidOffDate && formatDate(d.paidOffDate, "medium")}
                      {admin && (
                        <>
                          <TextAction
                            tone="link"
                            className="ml-2"
                            onClick={() => startEdit(d)}
                          >
                            edit
                          </TextAction>
                          <TextAction
                            tone="danger"
                            className="ml-2"
                            onClick={async () => {
                              if (
                                await confirm(
                                  `Delete ${d.name}?`,
                                  "Delete debt",
                                )
                              )
                                remove.mutate({ id: d.id });
                            }}
                          >
                            delete
                          </TextAction>
                        </>
                      )}
                    </span>
                  </li>
                ),
              )}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}
