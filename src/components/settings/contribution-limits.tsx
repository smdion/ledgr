"use client";

/** Settings tab for managing IRS contribution limits, FICA rates, and standard deductions by tax year with inline editing and year-over-year change indicators. */
import { SourceLinks } from "./source-links";
import { Card } from "@/components/ui/card";
import { SectionHeading } from "@/components/ui/section-heading";
import { TextAction } from "@/components/ui/text-action";
import { gainLossTextColor } from "@/lib/utils/colors";
import { AddYearPanel } from "./tax-year-actions";
import { trpc } from "@/lib/trpc";
import { useUser, isAdmin } from "@/lib/context/user-context";
import { InlineEdit } from "@/components/ui/inline-edit";
import { SettingsQueryBoundary, queryPending } from "./settings-query-boundary";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import {
  taxLimitGroups,
  type TaxLimitFormat,
} from "@/lib/config/tax-limit-keys";
type LimitFormat = TaxLimitFormat;

/** Display value ↔ stored value for a format (percent shows ×100), rounded
 *  to the stored scale so 1.45% round-trips exactly (no float noise that
 *  would read as an edit). */
const toInput = (value: string, format: LimitFormat) =>
  format === "percent" ? String(+(Number(value) * 100).toFixed(4)) : value;
const fromInput = (value: string, format: LimitFormat) =>
  format === "percent" ? String(+(Number(value) / 100).toFixed(6)) : value;
const display = (value: number, format: LimitFormat) =>
  format === "percent"
    ? formatPercent(value, 2)
    : format === "year"
      ? String(Math.round(value))
      : formatCurrency(value);

export function ContributionLimitsSettings({ year }: { year: number }) {
  const user = useUser();
  const admin = isAdmin(user);
  const utils = trpc.useUtils();
  const query = trpc.settings.contributionLimits.list.useQuery();
  const updateMut = trpc.settings.contributionLimits.update.useMutation({
    onSuccess: () => utils.settings.contributionLimits.list.invalidate(),
  });
  const deleteMut = trpc.settings.contributionLimits.delete.useMutation({
    onSuccess: () => utils.settings.contributionLimits.list.invalidate(),
  });
  const resetMut = trpc.settings.contributionLimits.resetToShipped.useMutation({
    onSuccess: () => utils.settings.contributionLimits.list.invalidate(),
  });

  if (queryPending(query)) return <SettingsQueryBoundary query={query} />;

  const yearData = (query.data ?? []).filter((l) => l.taxYear === year);
  if (yearData.length === 0)
    return (
      <Card title="Contribution & Tax Limits" titleAs="h2">
        <AddYearPanel
          message={<>No limits configured for {year} yet.</>}
          admin={admin}
          year={year}
        />
      </Card>
    );

  const limitsMap = new Map(yearData.map((l) => [l.limitType, l]));

  const handleSave = (
    { id, notes }: (typeof yearData)[number],
    value: string,
    format: LimitFormat,
  ) => {
    // A cleared field is no edit, never 0.
    if (value.trim() === "") return;
    updateMut.mutate({ id, value: fromInput(value, format), notes });
  };

  const limitGroups = taxLimitGroups();
  // Rows Ledgr doesn't use (an old key a household still has).
  const knownTypes = new Set(
    limitGroups.flatMap((g) => g.keys.map((k) => k.key)),
  );
  const unusedLimits = yearData.filter((l) => !knownTypes.has(l.limitType));

  // Compare with previous year for change indicators
  const earlier = (query.data ?? []).filter((l) => l.taxYear < year);
  const prevYear = Math.max(...earlier.map((l) => l.taxYear));
  const prevYearMap = new Map(
    earlier
      .filter((l) => l.taxYear === prevYear)
      .map((l) => [l.limitType, Number(l.value)]),
  );

  return (
    <Card title="Contribution & Tax Limits" titleAs="h2">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {limitGroups.map((group) => (
          <div key={group.label} className="overflow-hidden rounded-lg border">
            <div className="bg-surface-sunken border-b px-4 py-2">
              <SectionHeading as="h3">{group.label}</SectionHeading>
            </div>
            <div className="p-3">
              {group.keys.map((type, index) => {
                const record = limitsMap.get(type.key);
                // A year Ledgr ships past the senior deduction's last has no figure for it.
                if (!record) return null;
                const prevVal = prevYearMap.get(type.key);
                const currVal = Number(record.value);
                const changed =
                  prevVal !== undefined && Math.abs(currVal - prevVal) > 0.0001;

                return (
                  <div
                    key={type.key}
                    className={`flex items-center justify-between py-1 text-sm ${index > 0 ? "border-subtle border-t" : ""}`}
                  >
                    <span className="text-muted">
                      {type.label}
                      <SourceLinks
                        citations={record.shippedSources}
                        className="text-caption text-faint ml-2"
                      />
                      {record.origin === "user" &&
                        record.shippedValue !== null &&
                        Math.abs(Number(record.value) - record.shippedValue) >=
                          5e-7 && (
                          <span className="text-caption text-faint ml-2">
                            Ledgr&apos;s default:{" "}
                            {display(record.shippedValue, type.format)}
                          </span>
                        )}
                      {admin && record.shipped && record.origin === "user" && (
                        <TextAction
                          tone="link"
                          onClick={() => resetMut.mutate({ id: record.id })}
                          className="ml-2"
                          title="You changed this figure — put back Ledgr's default"
                        >
                          Reset to default
                        </TextAction>
                      )}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {changed && (
                        <span
                          className={`text-micro ${gainLossTextColor(currVal - prevVal)}`}
                          title={`${prevYear}: ${display(prevVal, type.format)}`}
                        >
                          {currVal > prevVal ? "▲" : "▼"}
                        </span>
                      )}
                      <InlineEdit
                        value={toInput(record.value, type.format)}
                        onSave={(v) => handleSave(record, v, type.format)}
                        formatDisplay={(v) =>
                          display(
                            Number(fromInput(v, type.format)),
                            type.format,
                          )
                        }
                        type="number"
                        min={0}
                        className="font-medium"
                        isEditable={admin}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {unusedLimits.length > 0 && (
        <div className="mt-4 overflow-hidden rounded-lg border">
          <div className="bg-surface-sunken border-b px-4 py-2">
            <SectionHeading as="h3">Not used by Ledgr</SectionHeading>
            <p className="text-faint text-xs">
              Figures saved from older versions that nothing reads any more.
            </p>
          </div>
          <div className="p-3">
            {unusedLimits.map((l, index) => (
              <div
                key={l.id}
                className={`flex items-center justify-between py-1 text-sm ${index > 0 ? "border-subtle border-t" : ""}`}
              >
                <span className="text-muted">{l.limitType}</span>
                <span className="flex items-center gap-2">
                  <span className="font-medium">
                    {Number(l.value).toLocaleString("en-US")}
                  </span>
                  {admin && (
                    <TextAction
                      tone="danger"
                      onClick={() => deleteMut.mutate({ id: l.id })}
                    >
                      Delete
                    </TextAction>
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <p className="text-faint mt-4 text-xs">
        Source: IRS annual limits. Click any value to edit.
      </p>
    </Card>
  );
}
