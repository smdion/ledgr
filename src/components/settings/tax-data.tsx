"use client";

/**
 * "Reference Data" settings shell. The 4 yearly tax tables share a year toggle listing the union
 * of their years, annotated with coverage ("2027 · 3/4") since each table is resolved separately;
 * Growth and glide paths and Fixed by Law have no year axis, so the toggle hides for them.
 */
import { useState } from "react";
import { SourceLinks } from "./source-links";
import { TaxDataUpdates } from "./tax-data-updates";
import { useToday } from "@/lib/hooks/use-today";
import { trpc } from "@/lib/trpc";
import { useUser, isAdmin } from "@/lib/context/user-context";
import { useViewChoice } from "@/lib/hooks/use-view-choice";
import {
  SK_SETTINGS_TAX_DATA_SECTION,
  SK_SETTINGS_TAX_DATA_YEAR,
} from "@/lib/constants/settings-keys";
import { TAX_YEAR_MIN, TAX_YEAR_MAX } from "@/lib/constants";
import { YearSelector } from "@/components/settings/year-selector";
import { ContributionLimitsSettings } from "@/components/settings/contribution-limits";
import { TaxBracketsSettings } from "@/components/settings/tax-brackets";
import { LtcgBracketsSettings } from "@/components/settings/ltcg-brackets";
import { IrmaaBracketsSettings } from "@/components/settings/irmaa-brackets";
import { IrsLimitGrowthSetting } from "./irs-limit-growth";
import { GrowthSettings } from "@/components/growth/growth-settings";
import { FixedByLaw } from "./fixed-by-law";
import { Tabs } from "@/components/ui/tabs";
import { DeleteYear, NewYearForm, useAddTaxYear } from "./tax-year-actions";
import { FormError } from "@/components/ui/form-error";
import { useDeepLinkParam } from "@/components/settings/use-deep-link-param";
import {
  SETTINGS_SECTION_PARAM,
  TAX_DATA_SECTIONS,
  TAX_YEAR_SECTIONS,
  type TaxDataSectionKey,
} from "@/lib/config/settings-sections";

const SECTIONS = TAX_DATA_SECTIONS;
type SectionKey = TaxDataSectionKey;
const SECTION_KEYS = SECTIONS.map((s) => s.key);
/** A stored section still on the page; one that is gone opens the first. */
const isSectionKey = (value: string): value is SectionKey =>
  SECTION_KEYS.some((key) => key === value);
type TaxYearSectionKey = (typeof TAX_YEAR_SECTIONS)[number]["key"];

/** Top-level tab keys SK_SETTINGS_ACTIVE_TAB may still hold; they seed
 *  SK_SETTINGS_TAX_DATA_SECTION (see settings-content.tsx). Kept apart from SectionKey on purpose:
 *  a stored key can name a section that is gone (the poverty levels'). */
export const OLD_TAX_TAB_KEYS: readonly string[] = [
  "limits",
  "tax",
  "ltcg",
  "irmaa",
  "fpl",
  "returns",
];

export function TaxDataSettings() {
  const thisYear = useToday().getFullYear();
  const user = useUser();
  const { data: sectionSources } =
    trpc.settings.taxData.listSectionSources.useQuery();
  const admin = isAdmin(user);

  const { data: limitsData } = trpc.settings.contributionLimits.list.useQuery();
  const { data: taxData } = trpc.settings.taxBrackets.list.useQuery();
  const { data: ltcgData } = trpc.settings.ltcgBrackets.list.useQuery();
  const { data: irmaaData } = trpc.settings.irmaaBrackets.list.useQuery();

  const yearsByTable: Record<TaxYearSectionKey, Set<number>> = {
    limits: new Set((limitsData ?? []).map((r) => r.taxYear)),
    tax: new Set((taxData ?? []).map((r) => r.taxYear)),
    ltcg: new Set((ltcgData ?? []).map((r) => r.taxYear)),
    irmaa: new Set((irmaaData ?? []).map((r) => r.taxYear)),
  };
  const tableCount = TAX_YEAR_SECTIONS.length;

  const [stored, setStored] = useViewChoice<string>(
    SK_SETTINGS_TAX_DATA_SECTION,
    "limits",
  );
  const [section, setSection] = useDeepLinkParam<SectionKey>(
    SETTINGS_SECTION_PARAM,
    SECTION_KEYS,
    [isSectionKey(stored) ? stored : "limits", setStored],
  );
  // The growth section and Fixed by Law have no year axis.
  const isYearSection = TAX_YEAR_SECTIONS.some((s) => s.key === section);
  const unionYears = Array.from(
    new Set(Object.values(yearsByTable).flatMap((s) => Array.from(s))),
  ).sort((a, b) => b - a);

  const coverage: Record<number, string> = {};
  for (const year of unionYears) {
    const n = TAX_YEAR_SECTIONS.filter((s) =>
      yearsByTable[s.key].has(year),
    ).length;
    coverage[year] = `${n}/${tableCount}`;
  }

  const [persistedYear, setPersistedYear] = useViewChoice<number>(
    SK_SETTINGS_TAX_DATA_YEAR,
    thisYear,
  );
  // Clamp: a persisted year missing from the union (e.g. its last row was
  // deleted) falls back to the newest year in it.
  const activeYear = unionYears.includes(persistedYear)
    ? persistedYear
    : (unionYears[0] ?? persistedYear);
  // A year Ledgr ships can't be deleted (it would come back on restart).
  const canDeleteYear =
    admin &&
    unionYears.includes(activeYear) &&
    limitsData !== undefined &&
    !limitsData.some((r) => r.taxYear === activeYear && r.shipped);

  const [showAddYear, setShowAddYear] = useState(false);
  const [newYear, setNewYear] = useState("");

  const addYear = useAddTaxYear();

  /** One step: every table copies its latest year forward as carried
   *  (replaced when a Ledgr update brings the real figures). */
  const handleAddYear = () => {
    const year = parseInt(newYear, 10);
    if (isNaN(year) || year < TAX_YEAR_MIN || year > TAX_YEAR_MAX) return;
    addYear.mutate(
      { year },
      {
        onSuccess: () => {
          setPersistedYear(year);
          setShowAddYear(false);
          setNewYear("");
        },
      },
    );
  };

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-[200px_1fr]">
      <nav>
        <Tabs
          look="side"
          value={section}
          onChange={setSection}
          tabs={SECTIONS.map((s) => ({ value: s.key, label: s.label }))}
        />
      </nav>

      <div>
        {isYearSection && <TaxDataUpdates admin={admin} />}

        {/* The growth section has no year axis — the shared toggle doesn't
            apply there and would just be inert/confusing. */}
        {isYearSection && (
          <div className="mb-2 flex flex-col items-end gap-2">
            <YearSelector
              years={unionYears}
              activeYear={activeYear}
              onSelectYear={setPersistedYear}
              admin={admin}
              ariaLabel="Tax data year"
              onAddYearClick={() => {
                setShowAddYear(!showAddYear);
                setNewYear(String((unionYears[0] ?? thisYear) + 1));
              }}
              coverage={coverage}
            />
            {showAddYear && (
              <NewYearForm
                year={newYear}
                onYearChange={setNewYear}
                onAdd={handleAddYear}
                isPending={addYear.isPending}
                onCancel={() => setShowAddYear(false)}
              />
            )}
            <FormError error={addYear.error} />
            {canDeleteYear && <DeleteYear key={activeYear} year={activeYear} />}
          </div>
        )}

        {/* All sections stay mounted so drafts survive switching; only visibility toggles. */}
        <div className={section === "limits" ? "" : "hidden"}>
          <ContributionLimitsSettings year={activeYear} />
          <IrsLimitGrowthSetting />
        </div>
        <div className={section === "tax" ? "" : "hidden"}>
          <SourceLinks
            citations={sectionSources?.[String(activeYear)]?.withholding ?? []}
            label="Source:"
            className="text-caption text-faint mb-2 block"
          />
          <TaxBracketsSettings year={activeYear} />
        </div>
        <div className={section === "ltcg" ? "" : "hidden"}>
          <SourceLinks
            citations={sectionSources?.[String(activeYear)]?.ltcg ?? []}
            label="Source:"
            className="text-caption text-faint mb-2 block"
          />
          <LtcgBracketsSettings year={activeYear} />
        </div>
        <div className={section === "irmaa" ? "" : "hidden"}>
          <SourceLinks
            citations={sectionSources?.[String(activeYear)]?.irmaa ?? []}
            label="Source:"
            className="text-caption text-faint mb-2 block"
          />
          <IrmaaBracketsSettings year={activeYear} />
        </div>
        <div className={section === "returns" ? "" : "hidden"}>
          <GrowthSettings />
        </div>
        <div className={section === "law" ? "" : "hidden"}>
          <FixedByLaw />
        </div>
      </div>
    </div>
  );
}
