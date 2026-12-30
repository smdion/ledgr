"use client";

/** General settings tab: people, the household, Retirement's auto-run switches and data sources. */
import { RETIREMENT_AUTO_RUN_LABELS } from "@/lib/config/display-labels/retirement-auto-run";
import { useSimulationRunSettings } from "@/lib/hooks/use-simulation-run-settings";
import { DataSourcesSettings } from "./data-sources";
import { HouseholdSettings } from "./household";
import { useRetirementAutoRun } from "@/lib/hooks/use-retirement-auto-run";
import { useViewChoice } from "@/lib/hooks/use-view-choice";
import { SK_SETTINGS_GENERAL_SECTION } from "@/lib/constants/settings-keys";
import { Card } from "@/components/ui/card";
import { Tabs } from "@/components/ui/tabs";
import { Toggle } from "@/components/ui/toggle";
import { PeopleSettings } from "@/components/settings/people";
import { useDeepLinkParam } from "@/components/settings/use-deep-link-param";
import {
  GENERAL_SECTIONS,
  SETTINGS_SECTION_PARAM,
  type GeneralSectionKey,
} from "@/lib/config/settings-sections";

const SECTION_KEYS = GENERAL_SECTIONS.map((s) => s.key);

export function GeneralSettings() {
  const [chosen, setSection] = useDeepLinkParam(
    SETTINGS_SECTION_PARAM,
    SECTION_KEYS,
    useViewChoice<GeneralSectionKey>(SK_SETTINGS_GENERAL_SECTION, "people"),
  );
  // The saved choice can name a section this version doesn't have.
  const section = SECTION_KEYS.includes(chosen) ? chosen : "people";

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-[200px_1fr]">
      <nav>
        <Tabs
          look="side"
          value={section}
          onChange={setSection}
          tabs={GENERAL_SECTIONS.map((s) => ({ value: s.key, label: s.label }))}
        />
      </nav>

      <div>
        {/* These two stay mounted, so an unsaved edit survives switching sections. */}
        <div className={section === "people" ? "" : "hidden"}>
          <PeopleSettings />
        </div>
        {section === "household" && <HouseholdSettings />}
        <div className={section === "retirement" ? "" : "hidden"}>
          <RetirementSettings />
        </div>
        {section === "dataSources" && <DataSourcesSettings />}
      </div>
    </div>
  );
}

export function RetirementSettings() {
  const autoRun = useRetirementAutoRun();
  const labels = RETIREMENT_AUTO_RUN_LABELS;
  const { numTrials } = useSimulationRunSettings();
  const rows = [
    [labels.projection, autoRun.projection],
    [labels.simulation(numTrials), autoRun.simulation],
    [labels.coastFireSimulation, autoRun.coastFireSimulation],
  ] as const;

  return (
    <Card title="Retirement" titleAs="h2" subtitle={labels.heading}>
      <div className="divide-subtle divide-y">
        {rows.map(([{ name, help }, [isChecked, onChange]]) => (
          <div key={name} className="flex items-center justify-between py-3">
            <div>
              <div className="text-primary text-sm font-medium">{name}</div>
              <div className="text-muted mt-0.5 text-xs">{help}</div>
            </div>
            <Toggle
              isChecked={isChecked}
              onChange={onChange}
              ariaLabel={name}
            />
          </div>
        ))}
      </div>
    </Card>
  );
}
