"use client";

/** Debug settings tab providing diagnostics mode toggle, data freshness date overrides, and a danger-zone full data reset. */
import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import { trpc } from "@/lib/trpc";
import {
  usePersistedToggle,
  usePersistedSetting,
} from "@/lib/hooks/use-persisted-setting";
import { useUser, isAdmin } from "@/lib/context/user-context";
import {
  SK_DIAG_MODE,
  SK_SETTINGS_DEBUG_SECTION,
} from "@/lib/constants/settings-keys";
import { Button } from "@/components/ui/button";
import { CARD_TITLE } from "@/components/ui/card-title";
import { Tabs } from "@/components/ui/tabs";
import { Toggle } from "@/components/ui/toggle";
import { FormError } from "@/components/ui/form-error";
import { FormField, FormInput } from "@/components/forms";
import { STATUS_COLORS } from "@/lib/utils/colors";
import { formatDate } from "@/lib/utils/format";
import { DATA_RESET_WARNING } from "@/lib/config/display-labels/data-reset";

/** A stored freshness value is "YYYY-MM-DD" or a full ISO timestamp; take the calendar day, as
 *  the sidebar's formatDate does, so both show the same date. */
function toDateInputValue(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw.slice(0, 10);
}

const DEBUG_SECTIONS = [
  { key: "diagnostics", label: "Diagnostics" },
  { key: "freshness", label: "Data Freshness" },
  { key: "danger", label: "Danger Zone" },
] as const;

type DebugSectionKey = (typeof DEBUG_SECTIONS)[number]["key"];

export function DebugSettings() {
  const [section, setSection] = usePersistedSetting<DebugSectionKey>(
    SK_SETTINGS_DEBUG_SECTION,
    "diagnostics",
  );

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-[200px_1fr]">
      <nav>
        <Tabs
          look="side"
          value={section}
          onChange={setSection}
          tabs={DEBUG_SECTIONS.map((s) => ({
            value: s.key,
            label:
              s.key === "danger" ? (
                <>
                  <TriangleAlert aria-hidden="true" className="h-3.5 w-3.5" />
                  {s.label}
                </>
              ) : (
                s.label
              ),
          }))}
        />
      </nav>

      <div>
        {/* All three stay mounted so unsaved drafts (dates, the reset
         *  confirmation text) survive switching sections. */}
        <div className={section === "diagnostics" ? "" : "hidden"}>
          <DiagnosticsSection />
        </div>
        <div className={section === "freshness" ? "" : "hidden"}>
          <DataFreshnessSection />
        </div>
        <div className={section === "danger" ? "" : "hidden"}>
          <DangerZoneSection />
        </div>
      </div>
    </div>
  );
}

function DiagnosticsSection() {
  const admin = isAdmin(useUser());
  const [diagnosticsMode, setDiagnosticsMode] = usePersistedToggle(
    SK_DIAG_MODE,
    false,
  );

  return (
    <div>
      <h3 className={`${CARD_TITLE} mb-3`}>Diagnostics</h3>
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-secondary text-sm font-medium">
            Diagnostics mode
          </div>
          <p className="text-muted text-xs">
            Show diagnostic tooltips and debug data on projection tables
            (withdrawal routing, Simulation proof notes, etc.)
          </p>
        </div>
        <Toggle
          isChecked={diagnosticsMode}
          onChange={setDiagnosticsMode}
          disabled={!admin}
          ariaLabel="Diagnostics mode"
        />
      </div>
    </div>
  );
}

function DataFreshnessSection() {
  const admin = isAdmin(useUser());
  const utils = trpc.useUtils();
  const { data } = trpc.settings.getDataFreshness.useQuery();
  const updateMut = trpc.settings.updateDataFreshness.useMutation({
    onSuccess: () => utils.settings.getDataFreshness.invalidate(),
  });

  const [balanceDate, setBalanceDate] = useState("");
  const [performanceDate, setPerformanceDate] = useState("");
  const [basisDate, setBasisDate] = useState("");

  const fields = [
    {
      key: "balance",
      label: "Balance last updated",
      current: data?.balanceDate ?? null,
      value: balanceDate,
      set: setBalanceDate,
    },
    {
      key: "performance",
      label: "Performance last updated",
      current: data?.performanceDate ?? null,
      value: performanceDate,
      set: setPerformanceDate,
    },
    {
      key: "basis",
      label: "Cost basis last updated",
      current: data?.basisDate ?? null,
      value: basisDate,
      set: setBasisDate,
    },
  ];

  const anyDraft = !!(balanceDate || performanceDate || basisDate);

  return (
    <div>
      <h3 className={`${CARD_TITLE} mb-3`}>Data Freshness Dates</h3>
      <p className="text-muted mb-4 text-xs">
        Change the dates the sidebar&apos;s Data indicator and the Performance
        page show. Balance moves your latest portfolio snapshot&apos;s date.
        Leave a field blank to keep its current value.
      </p>
      <div className="max-w-sm space-y-3">
        {fields.map((f) => (
          <FormField
            key={f.key}
            label={f.label}
            // Same formatDate the sidebar tooltip uses, so the two views
            // never disagree on the day.
            help={`Current: ${f.current ? formatDate(toDateInputValue(f.current)) : "—"}`}
          >
            <FormInput
              type="date"
              value={f.value}
              onChange={(e) => f.set(e.target.value)}
            />
          </FormField>
        ))}
        <Button
          variant="primary"
          size="sm"
          onClick={() => {
            if (!anyDraft) return;
            updateMut.mutate({
              ...(balanceDate ? { balanceDate } : {}),
              ...(performanceDate ? { performanceDate } : {}),
              ...(basisDate ? { basisDate } : {}),
            });
            setBalanceDate("");
            setPerformanceDate("");
            setBasisDate("");
          }}
          disabled={!anyDraft || updateMut.isPending || !admin}
        >
          {updateMut.isPending ? "Saving..." : "Update"}
        </Button>
        {updateMut.isSuccess && (
          <p className={`text-xs ${STATUS_COLORS.green.text}`}>
            Dates updated.
          </p>
        )}
        <FormError error={updateMut.error} />
      </div>
    </div>
  );
}

function DangerZoneSection() {
  const admin = isAdmin(useUser());
  const utils = trpc.useUtils();
  const [showReset, setShowReset] = useState(false);
  const [resetText, setResetText] = useState("");
  const resetMut = trpc.version.resetAllData.useMutation({
    onSuccess: () => {
      utils.invalidate();
      setShowReset(false);
      setResetText("");
    },
  });

  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold text-red-600">Danger Zone</h3>
      {showReset ? (
        <div className="space-y-2">
          <p className={`text-xs ${STATUS_COLORS.red.text}`}>
            {DATA_RESET_WARNING}
          </p>
          <p className="text-muted text-xs">
            Type <span className="font-mono font-bold">delete</span> to confirm:
          </p>
          <FormInput
            aria-label="Type delete to confirm"
            type="text"
            value={resetText}
            onChange={(e) => setResetText(e.target.value)}
            placeholder="delete"
            autoFocus
          />
          <div className="flex gap-2">
            <Button
              variant="danger"
              size="xs"
              onClick={() => resetMut.mutate({ confirmation: "delete" })}
              disabled={resetText !== "delete" || resetMut.isPending || !admin}
            >
              {resetMut.isPending ? "Clearing..." : "Clear All Data"}
            </Button>
            <Button
              variant="secondary"
              size="xs"
              onClick={() => {
                setShowReset(false);
                setResetText("");
              }}
            >
              Cancel
            </Button>
          </div>
          <FormError error={resetMut.error} />
        </div>
      ) : (
        <Button variant="danger" size="xs" onClick={() => setShowReset(true)}>
          Reset App — Clear All Data
        </Button>
      )}
    </div>
  );
}
