"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import {
  accountTypeToPerformanceCategory,
  performanceCategoryLabel,
} from "@/lib/config/display-labels";
import { accountDisplayName } from "@/lib/utils/format";
import type { MasterAccount } from "./types";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/popover";
import { TextAction } from "@/components/ui/text-action";

/**
 * Multi-select account picker for the Performance page's custom filter. Fully
 * controlled: it owns no server calls.
 */
export function AccountPicker({
  masterAccounts,
  selectedAccountIds,
  onChange,
}: {
  masterAccounts: MasterAccount[];
  selectedAccountIds: Set<number>;
  onChange: (ids: Set<number>) => void;
}) {
  const [open, setOpen] = useState(false);
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null);
  const [search, setSearch] = useState("");
  const [showInactive, setShowInactive] = useState(false);

  const visibleAccounts = masterAccounts.filter(
    (m) => showInactive || m.isActive,
  );
  // Compare against all master accounts, not the visible list: the default
  // selection includes inactive accounts, so a filtered count could read "21 of 8".
  const allIds = new Set(masterAccounts.map((m) => m.id));

  const groups = new Map<string, MasterAccount[]>();
  for (const m of visibleAccounts) {
    if (
      search &&
      !accountDisplayName(m).toLowerCase().includes(search.toLowerCase()) &&
      !m.institution.toLowerCase().includes(search.toLowerCase())
    ) {
      continue;
    }
    const key = accountTypeToPerformanceCategory(m.accountType);
    const list = groups.get(key) ?? [];
    list.push(m);
    groups.set(key, list);
  }
  for (const list of groups.values()) {
    list.sort((a, b) => a.displayOrder - b.displayOrder);
  }

  const toggle = (id: number) => {
    const next = new Set(selectedAccountIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next);
  };

  const toggleGroup = (accounts: MasterAccount[], select: boolean) => {
    const next = new Set(selectedAccountIds);
    for (const m of accounts) {
      if (select) next.add(m.id);
      else next.delete(m.id);
    }
    onChange(next);
  };

  const summaryLabel =
    selectedAccountIds.size === 0
      ? "No accounts"
      : allIds.size > 0 &&
          [...allIds].every((id) => selectedAccountIds.has(id)) &&
          selectedAccountIds.size === allIds.size
        ? "All accounts"
        : `${selectedAccountIds.size} of ${allIds.size} accounts`;

  return (
    <>
      <Button
        variant="secondary"
        size="xs"
        onClick={(e) => {
          setAnchorRect(e.currentTarget.getBoundingClientRect());
          setOpen(!open);
        }}
        title="Choose specific accounts to include"
      >
        {summaryLabel}
      </Button>

      {open &&
        anchorRect &&
        createPortal(
          <Popover
            onClose={() => setOpen(false)}
            layer="page"
            className="bg-surface-primary fixed max-h-96 w-80 overflow-y-auto rounded-lg border p-3 shadow-lg"
            style={{
              top: anchorRect.bottom + 4,
              left: Math.min(anchorRect.left, window.innerWidth - 340),
            }}
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-muted text-xs font-medium">
                Select accounts
              </span>
              <TextAction tone="muted" onClick={() => setOpen(false)}>
                Close
              </TextAction>
            </div>

            <input
              aria-label="Search accounts"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search accounts..."
              className="mb-2 w-full rounded border px-2 py-1 text-xs"
              autoFocus
            />

            <div className="text-caption mb-2 flex items-center justify-between">
              <TextAction tone="link" onClick={() => onChange(new Set(allIds))}>
                Select all
              </TextAction>
              <TextAction tone="link" onClick={() => onChange(new Set())}>
                Select none
              </TextAction>
              <label className="text-faint inline-flex cursor-pointer items-center gap-1">
                <input
                  type="checkbox"
                  checked={showInactive}
                  onChange={(e) => setShowInactive(e.target.checked)}
                />
                Show closed
              </label>
            </div>

            {groups.size === 0 && (
              <p className="text-faint py-4 text-center text-xs">
                No accounts match.
              </p>
            )}

            {[...groups.entries()].map(([category, accounts]) => {
              const allSelected = accounts.every((m) =>
                selectedAccountIds.has(m.id),
              );
              return (
                <div key={category} className="mb-1">
                  <div className="flex items-center justify-between px-1 py-0.5">
                    <span className="text-caption text-muted font-semibold tracking-wider">
                      {performanceCategoryLabel(category)}
                    </span>
                    <TextAction
                      tone="link"
                      onClick={() => toggleGroup(accounts, !allSelected)}
                    >
                      {allSelected ? "Deselect all" : "Select all"}
                    </TextAction>
                  </div>
                  {accounts.map((m) => (
                    <label
                      key={m.id}
                      className="text-secondary flex w-full cursor-pointer items-center gap-2 rounded px-2 py-1 text-left text-xs transition-colors hover:bg-blue-50"
                    >
                      <input
                        type="checkbox"
                        checked={selectedAccountIds.has(m.id)}
                        onChange={() => toggle(m.id)}
                      />
                      <span className={m.isActive ? "" : "text-faint"}>
                        {m.institution} — {accountDisplayName(m)}
                        {!m.isActive && " (closed)"}
                      </span>
                    </label>
                  ))}
                </div>
              );
            })}
          </Popover>,
          document.body,
        )}
    </>
  );
}
