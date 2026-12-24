"use client";

/** When automatic versions are made: a set schedule, or a cron line of your own. */

import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card } from "@/components/ui/card";
import { DEFAULT_AUTO_VERSION_SCHEDULE } from "@/lib/config/app-setting-defaults";

const NO_CRON_SECRET =
  "No automatic version is made: the server has no CRON_SECRET (32 characters or more).";

/** `canEdit`: setSchedule's `version` permission; without it the schedule is shown, not changed. */
export function ScheduleCard({ canEdit }: { canEdit: boolean }) {
  const utils = trpc.useUtils();
  const { data: scheduleData } = trpc.version.getSchedule.useQuery();
  const setScheduleMutation = trpc.version.setSchedule.useMutation({
    onSuccess: () => utils.version.getSchedule.invalidate(),
  });
  const [cronExpression, setCronExpression] = useState("");
  return (
    <Card title="Auto Schedule">
      <div className="flex items-center gap-2">
        <select
          aria-label="Auto Schedule"
          disabled={!canEdit}
          value={scheduleData?.schedule ?? DEFAULT_AUTO_VERSION_SCHEDULE}
          onChange={(e) => {
            const val = e.target.value as
              "off" | "daily" | "weekly" | "monthly" | "custom";
            if (val !== "custom") {
              setScheduleMutation.mutate({ schedule: val });
              setCronExpression("");
            } else {
              setCronExpression(scheduleData?.cronExpression ?? "0 2 * * *");
              setScheduleMutation.mutate({
                schedule: val,
                cronExpression: scheduleData?.cronExpression ?? "0 2 * * *",
              });
            }
          }}
          className="border-strong bg-surface-primary text-primary rounded border px-2 py-1 text-sm"
        >
          <option value="off">Off</option>
          <option value="daily">Daily</option>
          <option value="weekly">Weekly (Sunday)</option>
          <option value="monthly">Monthly (1st)</option>
          <option value="custom">Custom (cron)</option>
        </select>
        {setScheduleMutation.isPending && (
          <span className="text-faint animate-pulse text-xs">Saving...</span>
        )}
      </div>
      {scheduleData?.schedule === "custom" && (
        <div className="mt-2 flex items-center gap-2">
          <input
            type="text"
            disabled={!canEdit}
            value={cronExpression || scheduleData.cronExpression || "0 2 * * *"}
            onChange={(e) => setCronExpression(e.target.value)}
            placeholder="0 2 * * *"
            className="border-strong bg-surface-primary text-primary flex-1 rounded border px-2 py-1 font-mono text-sm"
          />
          {canEdit && (
            <button
              onClick={() => {
                const expr = cronExpression || "0 2 * * *";
                setScheduleMutation.mutate({
                  schedule: "custom",
                  cronExpression: expr,
                });
              }}
              className="px-2 py-1 text-xs text-blue-600 hover:text-blue-700"
            >
              Save
            </button>
          )}
        </div>
      )}
      <p className="text-faint mt-2 text-xs">
        Ledgr makes automatic versions itself, on the schedule chosen here.
      </p>
      {[
        ...(scheduleData?.notes ?? []),
        ...(scheduleData?.automatic === false ? [NO_CRON_SECRET] : []),
      ].map((text) => (
        <p key={text} role="note" className="text-caption mt-2 text-amber-600">
          {text}
        </p>
      ))}
    </Card>
  );
}
