"use client";

/** Settings tab for managing federal income tax withholding brackets (IRS Pub 15-T) by tax year, filing status, and W-4 checkbox, with inline editing. */
import { AddYearPanel } from "./tax-year-actions";
import { trpc } from "@/lib/trpc";
import { useUser, isAdmin } from "@/lib/context/user-context";
import { Card } from "@/components/ui/card";
import { InlineEdit } from "@/components/ui/inline-edit";
import { SectionHeading } from "@/components/ui/section-heading";
import { TextAction } from "@/components/ui/text-action";
import { SettingsQueryBoundary, queryPending } from "./settings-query-boundary";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { rateNumberToStore } from "@/lib/utils/match-rate";
import { W4_FILING_STATUS_VALUES } from "@/lib/config/filing-status";
import { FILING_STATUS_LABELS } from "@/lib/config/display-labels";
import { BracketSaveNotes } from "./bracket-save-notes";

type BracketEntry = {
  threshold: number;
  baseWithholding: number;
  rate: number;
};

function formatDollar(v: number): string {
  return formatCurrency(v);
}

function formatRate(v: number): string {
  return formatPercent(v, 1);
}

function parseDollar(raw: string): string {
  return raw.replace(/[$,\s]/g, "");
}

function parseRate(raw: string): string {
  return raw.replace(/%/g, "").trim();
}

/** A typed bracket field as stored: a rate from its percent's digits. */
function storedValue(field: keyof BracketEntry, typed: number): number {
  return field === "rate" ? rateNumberToStore(typed) : typed;
}

export function TaxBracketsSettings({ year }: { year: number }) {
  const user = useUser();
  const admin = isAdmin(user);
  const utils = trpc.useUtils();
  const query = trpc.settings.taxBrackets.list.useQuery();
  const updateMutation = trpc.settings.taxBrackets.update.useMutation({
    onSuccess: () => utils.settings.taxBrackets.invalidate(),
  });
  const resetMutation = trpc.settings.taxBrackets.resetToShipped.useMutation({
    onSuccess: () => utils.settings.taxBrackets.invalidate(),
  });

  if (queryPending(query)) return <SettingsQueryBoundary query={query} />;

  const yearData = (query.data ?? []).filter((tb) => tb.taxYear === year);

  const handleBracketUpdate = (
    tbId: number,
    brackets: BracketEntry[],
    bracketIndex: number,
    field: keyof BracketEntry,
    rawValue: string,
  ) => {
    const numValue = parseFloat(rawValue);
    if (isNaN(numValue)) return;

    const newBrackets = brackets.map((b, i) =>
      i === bracketIndex ? { ...b, [field]: storedValue(field, numValue) } : b,
    );
    updateMutation.mutate({ id: tbId, brackets: newBrackets });
  };

  if (yearData.length === 0) {
    return (
      <Card title="Tax Brackets" titleAs="h2">
        <AddYearPanel
          message={<>No tax brackets configured for {year}.</>}
          admin={admin}
          year={year}
        />
      </Card>
    );
  }

  return (
    <Card title="Tax Brackets" titleAs="h2">
      <BracketSaveNotes save={updateMutation} />

      <div className="space-y-6">
        {W4_FILING_STATUS_VALUES.map((status) => {
          const statusBrackets = yearData.filter(
            (tb) => tb.filingStatus === status,
          );
          if (statusBrackets.length === 0) return null;

          return (
            <div key={status} className="overflow-hidden rounded-lg border">
              <div className="bg-surface-sunken flex items-baseline gap-2 border-b px-4 py-2">
                <SectionHeading as="h3">
                  {FILING_STATUS_LABELS[status]}
                </SectionHeading>
                {admin &&
                  statusBrackets.some(
                    (tb) => tb.shipped && tb.origin === "user",
                  ) && (
                    <TextAction
                      tone="link"
                      onClick={async () => {
                        for (const tb of statusBrackets)
                          if (tb.shipped && tb.origin === "user")
                            await resetMutation.mutateAsync({ id: tb.id });
                      }}
                      title="You changed these tables — put back Ledgr's default"
                    >
                      Reset to default
                    </TextAction>
                  )}
              </div>

              <div className="grid grid-cols-1 divide-y lg:grid-cols-2 lg:divide-x lg:divide-y-0">
                {statusBrackets
                  .sort(
                    (a, b) => (a.w4Checkbox ? 1 : 0) - (b.w4Checkbox ? 1 : 0),
                  )
                  .map((tb) => {
                    const brackets = tb.brackets as BracketEntry[];
                    return (
                      <div key={tb.id} className="p-3">
                        <p className="text-muted mb-2 text-xs font-medium tracking-wide uppercase">
                          {tb.w4Checkbox
                            ? "W-4 Box 2(c) Checked"
                            : "W-4 Box 2(c) Not Checked"}
                        </p>
                        <table className="w-full border-collapse text-sm">
                          <thead>
                            <tr className="text-muted text-xs">
                              <th className="pb-1 text-left font-normal">
                                Over
                              </th>
                              <th className="pb-1 text-right font-normal">
                                Base
                              </th>
                              <th className="pb-1 text-right font-normal">
                                Rate
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {brackets.map((b, i) => (
                              <tr
                                key={b.threshold}
                                className="border-subtle border-t"
                              >
                                <td className="py-1 pr-2">
                                  <InlineEdit
                                    value={b.threshold.toString()}
                                    formatDisplay={() =>
                                      formatDollar(b.threshold)
                                    }
                                    parseInput={parseDollar}
                                    onSave={(v) =>
                                      handleBracketUpdate(
                                        tb.id,
                                        brackets,
                                        i,
                                        "threshold",
                                        v,
                                      )
                                    }
                                    type="number"
                                    className="text-sm"
                                    isEditable={admin}
                                  />
                                </td>
                                <td className="px-2 py-1 text-right">
                                  <InlineEdit
                                    value={b.baseWithholding.toString()}
                                    formatDisplay={() =>
                                      formatDollar(b.baseWithholding)
                                    }
                                    parseInput={parseDollar}
                                    onSave={(v) =>
                                      handleBracketUpdate(
                                        tb.id,
                                        brackets,
                                        i,
                                        "baseWithholding",
                                        v,
                                      )
                                    }
                                    type="number"
                                    className="text-sm"
                                    isEditable={admin}
                                  />
                                </td>
                                <td className="py-1 pl-2 text-right">
                                  <InlineEdit
                                    value={(b.rate * 100).toFixed(1)}
                                    formatDisplay={() => formatRate(b.rate)}
                                    parseInput={parseRate}
                                    onSave={(v) =>
                                      handleBracketUpdate(
                                        tb.id,
                                        brackets,
                                        i,
                                        "rate",
                                        v,
                                      )
                                    }
                                    type="number"
                                    className="text-sm"
                                    isEditable={admin}
                                  />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  })}
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-faint mt-4 text-xs">
        Source: IRS Publication 15-T. Click any value to edit. Edit rates as
        percentages (e.g., enter 22 for 22%).
      </p>
    </Card>
  );
}
