"use client";

/** Database versions page for browsing, comparing, and restoring historical data states. */

import { useState, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { CreateVersionDialog } from "@/components/versions/create-version-dialog";
import { DeleteVersionDialog } from "@/components/versions/delete-version-dialog";
import { RestoreDialog } from "@/components/versions/restore-dialog";
import { ImportDialog } from "@/components/versions/import-dialog";
import {
  ValueNotes,
  useRestoreNotes,
} from "@/components/versions/restore-notices";
import { VersionList } from "@/components/versions/version-list";
import { VersionPreview } from "@/components/versions/version-preview";
import { calendarDateOf } from "@/lib/utils/calendar-date";

/** Downloads the export as a JSON file. */
async function handleExport() {
  try {
    const res = await fetch("/api/versions/export");
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: res.statusText }));
      alert(`Export failed: ${err.error ?? res.statusText}`);
      return;
    }
    const blob = await res.blob();
    const disposition = res.headers.get("Content-Disposition") ?? "";
    const match = disposition.match(/filename="(.+)"/);
    const filename =
      match?.[1] ?? `ledgr-backup-${calendarDateOf(new Date())}.json`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  } catch {
    alert("Export failed: network error");
  }
}

export function VersionsContent() {
  const utils = trpc.useUtils();
  const { data: versions, isLoading } = trpc.version.list.useQuery();
  const { data: retentionData } = trpc.version.getRetention.useQuery();
  const { data: scheduleData } = trpc.version.getSchedule.useQuery();
  const { data: upgradeBanner } = trpc.version.getUpgradeBanner.useQuery();

  const createMutation = trpc.version.create.useMutation({
    onSuccess: () => {
      utils.version.list.invalidate();
      setShowCreateForm(false);
      setCreateName("");
      setCreateDescription("");
    },
  });
  const deleteMutation = trpc.version.delete.useMutation({
    onSuccess: () => utils.version.list.invalidate(),
  });
  const restoreMutation = trpc.version.restore.useMutation({
    onSuccess: (restored) => {
      restoreNotes.take(restored);
      utils.version.list.invalidate();
      setRestoreTarget(null);
      setRestoreConfirmText("");
    },
  });
  const setRetentionMutation = trpc.version.setRetention.useMutation({
    onSuccess: () => utils.version.getRetention.invalidate(),
  });
  const dismissBannerMutation = trpc.version.dismissUpgradeBanner.useMutation({
    onSuccess: () => utils.version.getUpgradeBanner.invalidate(),
  });
  const setScheduleMutation = trpc.version.setSchedule.useMutation({
    onSuccess: () => utils.version.getSchedule.invalidate(),
  });

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createDescription, setCreateDescription] = useState("");

  // Delete confirm state
  const [deleteTarget, setDeleteTarget] = useState<number | null>(null);

  // Restore state
  const [restoreTarget, setRestoreTarget] = useState<{
    id: number;
    name: string;
  } | null>(null);
  const [restoreConfirmText, setRestoreConfirmText] = useState("");
  const [restoreCreateBackup, setRestoreCreateBackup] = useState(true);

  const [previewVersionId, setPreviewVersionId] = useState<number | null>(null);

  // Retention editing
  const [editingRetention, setEditingRetention] = useState(false);
  const [retentionValue, setRetentionValue] = useState(30);

  // Import state
  const [showImportConfirm, setShowImportConfirm] = useState(false);
  const [importConfirmText, setImportConfirmText] = useState("");
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importLoading, setImportLoading] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importTableNames, setImportTableNames] = useState<string[] | null>(
    null,
  );
  const [cronExpression, setCronExpression] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const restoreNotes = useRestoreNotes();

  // Reset state
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState("");
  const resetMutation = trpc.version.resetAllData.useMutation({
    onSuccess: () => {
      utils.invalidate();
      setShowResetConfirm(false);
      setResetConfirmText("");
    },
  });

  const { data: restoreDataLoss } = trpc.version.listRestoreDataLoss.useQuery(
    { id: restoreTarget?.id ?? 0 },
    { enabled: !!restoreTarget },
  );
  const { data: importDataLoss } = trpc.version.listImportDataLoss.useQuery(
    { tableNames: importTableNames ?? [] },
    { enabled: showImportConfirm && importTableNames !== null },
  );

  const handleCreate = () => {
    if (!createName.trim()) return;
    createMutation.mutate({
      name: createName.trim(),
      description: createDescription.trim() || undefined,
    });
  };

  const handleDelete = (id: number) => {
    deleteMutation.mutate({ id });
    setDeleteTarget(null);
  };
  const handleImportSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) {
      setImportFile(file);
      setShowImportConfirm(true);
      setImportConfirmText("");
      setImportError(null);
      setImportTableNames(null);
      // Read only the table names, for the data-loss warning. A file that
      // doesn't parse is left to the import itself to reject.
      file
        .text()
        .then((text) => {
          const parsed = JSON.parse(text) as { tables?: unknown };
          if (parsed.tables && typeof parsed.tables === "object") {
            setImportTableNames(Object.keys(parsed.tables));
          }
        })
        .catch(() => {});
    }
  };

  const handleImport = async () => {
    if (!importFile || importConfirmText !== "IMPORT") return;
    setImportLoading(true);
    setImportError(null);
    try {
      const formData = new FormData();
      formData.append("file", importFile);
      const res = await fetch("/api/versions/import", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Import failed");
      restoreNotes.take(json);
      utils.version.list.invalidate();
      setShowImportConfirm(false);
      setImportFile(null);
      setImportConfirmText("");
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Import failed");
    } finally {
      setImportLoading(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Versions"
        subtitle="Full-database versioning with automatic and manual save points"
      >
        <Button size="xs" onClick={() => setShowCreateForm(true)}>
          Create Version
        </Button>
      </PageHeader>

      <ValueNotes notes={restoreNotes.shown} onDismiss={restoreNotes.dismiss} />

      {/* Upgrade banner */}
      {upgradeBanner && (
        <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 p-4 dark:border-blue-800 dark:bg-blue-950/30">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-blue-900 dark:text-blue-200">
                Upgrade complete
              </h3>
              <p className="mt-1 text-sm text-blue-800 dark:text-blue-300">
                Your data was updated automatically. A backup from before the
                upgrade was saved to{" "}
                <code className="rounded bg-blue-100 px-1 py-0.5 font-mono text-xs dark:bg-blue-900/50">
                  {upgradeBanner.backupPath}
                </code>
                .
              </p>
              <p className="mt-1.5 text-xs text-blue-700 dark:text-blue-400">
                {upgradeBanner.backupPath.endsWith(".db")
                  ? "To go back, stop Ledgr, put this file in place of your database file, and start the previous version."
                  : "To go back to it, use Import Backup above. Older backups can still be imported — they're converted to the current version automatically."}
              </p>
              {upgradeBanner.backupPath.startsWith("/tmp/") && (
                <p className="mt-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                  This copy is inside the container and is lost when the
                  container is recreated — copy it somewhere safe, and set
                  LEDGR_BACKUP_DIR to a mounted folder.
                </p>
              )}
            </div>
            <button
              onClick={() => dismissBannerMutation.mutate()}
              disabled={dismissBannerMutation.isPending}
              className="shrink-0 rounded px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100 dark:text-blue-300 dark:hover:bg-blue-900/50"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Create form modal */}
      <CreateVersionDialog
        showCreateForm={showCreateForm}
        createName={createName}
        setCreateName={setCreateName}
        createDescription={createDescription}
        setCreateDescription={setCreateDescription}
        handleCreate={handleCreate}
        createMutation={createMutation}
        setShowCreateForm={setShowCreateForm}
      />

      {/* Settings row: schedule + retention + backup/restore */}
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card title="Auto Schedule">
          <div className="flex items-center gap-2">
            <select
              aria-label="Auto Schedule"
              value={scheduleData?.schedule ?? "daily"}
              onChange={(e) => {
                const val = e.target.value as
                  "off" | "daily" | "weekly" | "monthly" | "custom";
                if (val !== "custom") {
                  setScheduleMutation.mutate({ schedule: val });
                  setCronExpression("");
                } else {
                  setCronExpression(
                    scheduleData?.cronExpression ?? "0 2 * * *",
                  );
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
              <span className="text-faint animate-pulse text-xs">
                Saving...
              </span>
            )}
          </div>
          {(scheduleData?.schedule === "custom" || cronExpression) &&
            scheduleData?.schedule === "custom" && (
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="text"
                  value={
                    cronExpression || scheduleData.cronExpression || "0 2 * * *"
                  }
                  onChange={(e) => setCronExpression(e.target.value)}
                  placeholder="0 2 * * *"
                  className="border-strong bg-surface-primary text-primary flex-1 rounded border px-2 py-1 font-mono text-sm"
                />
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
              </div>
            )}
          <p className="text-faint mt-2 text-xs">
            {scheduleData?.schedule === "custom"
              ? "Configure the external cron job to call the version API endpoint on this schedule."
              : "Automatic versions are created by a cron job on the configured schedule."}
          </p>
        </Card>

        <Card title="Retention">
          {editingRetention ? (
            <div className="flex items-center gap-2">
              <input
                aria-label="Retention"
                type="number"
                min={1}
                max={365}
                value={retentionValue}
                onChange={(e) => setRetentionValue(Number(e.target.value))}
                className="border-strong bg-surface-primary text-primary w-20 rounded border px-2 py-1 text-sm"
              />
              <button
                onClick={() => {
                  setRetentionMutation.mutate({ count: retentionValue });
                  setEditingRetention(false);
                }}
                className="text-xs text-blue-600 hover:text-blue-700"
              >
                Save
              </button>
              <button
                onClick={() => setEditingRetention(false)}
                className="text-faint hover:text-secondary text-xs"
              >
                Cancel
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-primary font-mono text-2xl font-semibold">
                {retentionData?.retentionCount ?? 30}
              </span>
              <span className="text-muted text-sm">auto versions kept</span>
              <button
                onClick={() => {
                  setRetentionValue(retentionData?.retentionCount ?? 30);
                  setEditingRetention(true);
                }}
                className="ml-auto text-xs text-blue-600 hover:text-blue-700"
              >
                Edit
              </button>
            </div>
          )}
          <p className="text-faint mt-2 text-xs">
            Manual versions are never auto-deleted.
          </p>
        </Card>

        <Card title="Backup / Restore">
          <div className="flex flex-col gap-2">
            <button
              onClick={handleExport}
              className="w-full rounded bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
            >
              Download Backup
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="text-secondary bg-surface-elevated hover:bg-surface-strong w-full rounded px-3 py-1.5 text-xs font-medium"
            >
              Import Backup
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              onChange={handleImportSelect}
              className="hidden"
            />
          </div>
          <p className="text-faint mt-2 text-xs">
            Export all data as JSON for disaster recovery or environment
            migration.
          </p>
        </Card>

        <Card title="Danger Zone">
          {showResetConfirm ? (
            <div className="space-y-3">
              <p className="text-xs text-red-600">
                This will permanently delete all your financial data. Versions
                and app settings will be preserved. This cannot be undone.
              </p>
              <p className="text-muted text-xs">
                Type <span className="font-mono font-bold">delete</span> to
                confirm:
              </p>
              <input
                type="text"
                value={resetConfirmText}
                onChange={(e) => setResetConfirmText(e.target.value)}
                placeholder="delete"
                className="bg-surface-primary w-full rounded border border-red-300 px-2 py-1.5 text-sm focus:ring-1 focus:ring-red-400 focus:outline-none"
                autoFocus
              />
              <div className="flex gap-2">
                <Button
                  variant="danger"
                  size="xs"
                  className="flex-1"
                  onClick={() =>
                    resetMutation.mutate({ confirmation: "delete" })
                  }
                  disabled={
                    resetConfirmText !== "delete" || resetMutation.isPending
                  }
                >
                  {resetMutation.isPending ? "Clearing..." : "Clear All Data"}
                </Button>
                <button
                  onClick={() => {
                    setShowResetConfirm(false);
                    setResetConfirmText("");
                  }}
                  className="text-secondary bg-surface-elevated hover:bg-surface-strong rounded px-3 py-1.5 text-xs font-medium transition-colors"
                >
                  Cancel
                </button>
              </div>
              {resetMutation.error && (
                <p className="text-xs text-red-600">
                  {resetMutation.error.message}
                </p>
              )}
            </div>
          ) : (
            <div>
              <button
                onClick={() => setShowResetConfirm(true)}
                className="w-full rounded border border-red-300 px-3 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50"
              >
                Reset App — Clear All Data
              </button>
              <p className="text-faint mt-2 text-xs">
                Removes all financial data. Download a backup first.
              </p>
            </div>
          )}
        </Card>
      </div>

      <VersionList
        versions={versions}
        isLoading={isLoading}
        previewVersionId={previewVersionId}
        setPreviewVersionId={setPreviewVersionId}
        setRestoreTarget={setRestoreTarget}
        setDeleteTarget={setDeleteTarget}
      />

      {previewVersionId && (
        <VersionPreview key={previewVersionId} versionId={previewVersionId} />
      )}

      {/* Restore confirmation modal */}
      <RestoreDialog
        restoreTarget={restoreTarget}
        restoreDataLoss={restoreDataLoss}
        restoreCreateBackup={restoreCreateBackup}
        setRestoreCreateBackup={setRestoreCreateBackup}
        restoreConfirmText={restoreConfirmText}
        setRestoreConfirmText={setRestoreConfirmText}
        restoreMutation={restoreMutation}
        createMutation={createMutation}
        setRestoreTarget={setRestoreTarget}
      />

      {/* Delete confirmation modal */}
      <DeleteVersionDialog
        deleteTarget={deleteTarget}
        handleDelete={handleDelete}
        deleteMutation={deleteMutation}
        setDeleteTarget={setDeleteTarget}
      />

      {/* Import confirmation modal */}
      <ImportDialog
        showImportConfirm={showImportConfirm}
        importFile={importFile}
        importDataLoss={importDataLoss}
        importConfirmText={importConfirmText}
        setImportConfirmText={setImportConfirmText}
        importError={importError}
        handleImport={handleImport}
        importLoading={importLoading}
        setShowImportConfirm={setShowImportConfirm}
        setImportFile={setImportFile}
        setImportError={setImportError}
      />
    </div>
  );
}
