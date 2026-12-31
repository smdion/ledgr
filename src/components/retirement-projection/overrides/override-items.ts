import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { percentForForm } from "@/lib/utils/match-rate";
import type { Dispatch, SetStateAction } from "react";
import type { ProjectionState } from "../projection-table-types";
import { catDisplayLabel } from "../projection-display";
import type { OverrideType } from "./override-options";

export function pushAccumOverrideItems(
  state: ProjectionState,
  items: {
    id: string;
    year: number;
    phase: "pre" | "post" | "life";
    type: string;
    summary: string;
    color: string;
    doesNothing?: true;
    onDelete?: () => void;
    onEdit?: () => void;
  }[],
  setSelectedYear: Dispatch<SetStateAction<string>>,
  setSelectedType: Dispatch<SetStateAction<OverrideType | null>>,
  setEditingOverride: Dispatch<
    SetStateAction<{
      phase: "pre" | "post" | "life";
      index: number;
      deleteFirst: () => void;
      initialValue?: string;
    } | null>
  >,
  setWizardStep: Dispatch<SetStateAction<"type" | "year" | "fields">>,
  setShowWizard: Dispatch<SetStateAction<boolean>>,
) {
  for (let i = 0; i < state.accumOverrides.length; i++) {
    const o = state.accumOverrides[i]!;
    const parts: string[] = [];
    // The form that edits the row; none for a setting no form has.
    const editType: OverrideType | undefined = o.reset
      ? "reset"
      : o.lumpSums?.length
        ? "lump_sum"
        : o.contributionRate != null
          ? "contribution_rate"
          : undefined;
    // A saved working-year routing that nothing reads, until the bridge release drops it. The
    // Roth shares some old rows also hold still count for this year's paycheck.
    const doesNothing =
      !editType &&
      !o.taxSplits &&
      Boolean(
        o.routingMode ?? o.accountOrder ?? o.accountSplits ?? o.taxTypeCaps,
      );
    if (doesNothing) parts.push("No longer does anything. It can be deleted.");
    if (o.contributionRate != null)
      parts.push(`Contribution cap: ${formatPercent(o.contributionRate, 1)}`);
    if (o.lumpSums?.length)
      parts.push(
        o.lumpSums
          .map(
            (ls) =>
              `+${formatCurrency(ls.amount)} ${ls.label ?? ""} → ${ls.targetAccountName ?? catDisplayLabel[ls.targetAccount] ?? ls.targetAccount}`,
          )
          .join(", "),
      );
    if (o.reset) parts.push("Back to profile settings");
    if (o.notes) parts.push(`(${o.notes})`);
    const index = i;
    items.push({
      id: `accum-${o.year}-${i}`,
      year: o.year,
      phase: "pre",
      type: o.reset
        ? "Reset"
        : o.lumpSums?.length
          ? "Lump Sum"
          : o.contributionRate != null
            ? "Contribution"
            : doesNothing
              ? "Account Routing"
              : "Change",
      summary: parts.join(" · ") || "Change",
      color: "emerald",
      ...(doesNothing ? { doesNothing } : {}),
      onDelete: () =>
        state.setAccumOverrides((prev) => prev.filter((_, j) => j !== index)),
      onEdit: editType
        ? () => {
            setSelectedYear(String(o.year));
            setSelectedType(editType);
            setEditingOverride({
              phase: "pre",
              index: index,
              deleteFirst: () =>
                state.setAccumOverrides((prev) =>
                  prev.filter((_, j) => j !== index),
                ),
              initialValue:
                o.contributionRate != null
                  ? percentForForm(o.contributionRate)
                  : undefined,
            });
            setWizardStep("fields");
            setShowWizard(true);
          }
        : undefined,
    });
  }
}

export function pushDecumOverrideItems(
  state: ProjectionState,
  items: {
    id: string;
    year: number;
    phase: "pre" | "post" | "life";
    type: string;
    summary: string;
    color: string;
    onDelete?: () => void;
    onEdit?: () => void;
  }[],
  setSelectedYear: Dispatch<SetStateAction<string>>,
  setSelectedType: Dispatch<SetStateAction<OverrideType | null>>,
  setEditingOverride: Dispatch<
    SetStateAction<{
      phase: "pre" | "post" | "life";
      index: number;
      deleteFirst: () => void;
      initialValue?: string;
    } | null>
  >,
  setWizardStep: Dispatch<SetStateAction<"type" | "year" | "fields">>,
  setShowWizard: Dispatch<SetStateAction<boolean>>,
) {
  for (let i = 0; i < state.decumOverrides.length; i++) {
    const o = state.decumOverrides[i]!;
    const parts: string[] = [];
    if (o.rothConversionTarget != null)
      parts.push(
        `Roth Conv: ${o.rothConversionTarget === 0 ? "Off" : formatPercent(o.rothConversionTarget, 0)}`,
      );
    if (o.lumpSums?.length)
      parts.push(
        o.lumpSums
          .map(
            (ls) =>
              `+${formatCurrency(ls.amount)} ${ls.label ?? ""} → ${ls.targetAccountName ?? catDisplayLabel[ls.targetAccount] ?? ls.targetAccount}`,
          )
          .join(", "),
      );
    if (o.reset) parts.push("Back to profile settings");
    if (o.notes) parts.push(`(${o.notes})`);
    const index = i;
    items.push({
      id: `decum-${o.year}-${i}`,
      year: o.year,
      phase: "post",
      type: o.reset ? "Reset" : o.lumpSums?.length ? "Lump Sum" : "Change",
      summary: parts.join(" · ") || "Change",
      color: "amber",
      onDelete: () =>
        state.setDecumOverrides((prev) => prev.filter((_, j) => j !== index)),
      onEdit: () => {
        setSelectedYear(String(o.year));
        setSelectedType(
          o.reset
            ? "reset"
            : o.lumpSums?.length
              ? "lump_sum"
              : o.rothConversionTarget != null
                ? "roth_conversion"
                : "routing",
        );
        setEditingOverride({
          phase: "post",
          index: index,
          deleteFirst: () =>
            state.setDecumOverrides((prev) =>
              prev.filter((_, j) => j !== index),
            ),
          initialValue:
            o.rothConversionTarget != null
              ? percentForForm(o.rothConversionTarget)
              : undefined,
        });
        setWizardStep("fields");
        setShowWizard(true);
      },
    });
  }
}
