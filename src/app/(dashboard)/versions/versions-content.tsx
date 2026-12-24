"use client";

/** Database versions page for browsing, comparing, and restoring historical data states. */

import { useState, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { CreateVersionDialog } from "@/components/versions/create-version-dialog";
import { DangerZoneCard } from "@/components/versions/danger-zone-card";
import { DeleteVersionDialog } from "@/components/versions/delete-version-dialog";
import { RestoreDialog } from "@/components/versions/restore-dialog";
import { RetentionCard } from "@/components/versions/retention-card";
import { ImportDialog } from "@/components/versions/import-dialog";
import {
  ValueNotes,
  useRestoreNotes,
} from "@/components/versions/restore-notices";
import { ScheduleCard } from "@/components/versions/schedule-card";
import { UpgradeBanner } from "@/components/versions/upgrade-banner";
import { VersionList } from "@/components/versions/version-list";
import { VersionPreview } from "@/components/versions/version-preview";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { hasPermission, isAdmin, useUser } from "@/lib/context/user-context";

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
  const user = useUser();
  // versionProcedure's gate, and the versions routes'; clearing all data is adminProcedure.
  const canManage = hasPermission(user, "version");
  const utils = trpc.useUtils();
  const { data: versions, isLoading } = trpc.version.list.useQuery();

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

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createDescription, setCreateDescription] = useState("");

  const [deleteTarget, setDeleteTarget] = useState<number | null>(null);

  const [restoreTarget, setRestoreTarget] = useState<{
    id: number;
    name: string;
  } | null>(null);
  const [restoreConfirmText, setRestoreConfirmText] = useState("");
  const [restoreCreateBackup, setRestoreCreateBackup] = useState(true);

  const [previewVersionId, setPreviewVersionId] = useState<number | null>(null);

  const [showImportConfirm, setShowImportConfirm] = useState(false);
  const [importConfirmText, setImportConfirmText] = useState("");
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importLoading, setImportLoading] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importTableNames, setImportTableNames] = useState<string[] | null>(
    null,
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  const restoreNotes = useRestoreNotes();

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
        {canManage && (
          <Button size="xs" onClick={() => setShowCreateForm(true)}>
            Create Version
          </Button>
        )}
      </PageHeader>

      <ValueNotes notes={restoreNotes.shown} onDismiss={restoreNotes.dismiss} />

      <UpgradeBanner />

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

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <ScheduleCard canEdit={canManage} />
        <RetentionCard canEdit={canManage} />

        {canManage && (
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
        )}
        {isAdmin(user) && <DangerZoneCard />}
      </div>

      <VersionList
        canManage={canManage}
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

      <DeleteVersionDialog
        deleteTarget={deleteTarget}
        handleDelete={handleDelete}
        deleteMutation={deleteMutation}
        setDeleteTarget={setDeleteTarget}
      />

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
