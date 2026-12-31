"use client";

/**
 * Integrations preview section mapping Ledgr performance/asset/mortgage/debt accounts to the budget
 * API's tracking accounts: which way each link goes, an "Add new mapping" row, and creating
 * assets from unmapped remote accounts.
 */
import React, { useState } from "react";
import { formatCurrency } from "@/lib/utils/format";
import { API_SYNC_DIRECTION_VALUES } from "@/lib/config/enum-values";
import {
  isCashOrDebtLocalId,
  linkDirection,
  mappingsWithTypedIds,
} from "@/lib/pure/sync/account-mapping";
import type { PreviewData, Service } from "../integrations-types";
import { useIntegrationPortfolioMutations } from "./use-integration-portfolio-mutations";
import { SyncDirectionChip } from "./sync-direction-chip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TextAction } from "@/components/ui/text-action";
import {
  SectionSummaryBadge,
  SectionSummaryRow,
} from "./section-summary-badge";
import {
  mappedLocalLabel,
  pickedAccount,
  renderRollupSummary,
  renderUnmappedTracking,
  renderLocalAccountOptions,
  renderRemoteAccountOptions,
} from "./portfolio-mapping-lists";

type Props = {
  service: Service;
  portfolio: NonNullable<PreviewData["portfolio"]>;
};

export function PortfolioSection({ service, portfolio }: Props) {
  const {
    updateMappings: updateMappingsMut,
    createAssetAndMap: createAssetAndMapMut,
  } = useIntegrationPortfolioMutations();

  const [newPortfolioLocal, setNewPortfolioLocal] = useState("");
  const [newPortfolioRemote, setNewPortfolioRemote] = useState("");

  const newPortfolioLocalId = newPortfolioLocal.split("|")[0] ?? "";
  const newPortfolioIsCashOrCredit = isCashOrDebtLocalId(newPortfolioLocalId);
  const newPortfolioDirection = linkDirection({ localId: newPortfolioLocalId });

  if (portfolio.trackingAccounts.length === 0) return null;

  const mappedRemoteIds = new Set(
    portfolio.existingMappings.map((m) => m.remoteAccountId),
  );
  const unmappedCount = portfolio.trackingAccounts.filter(
    (a) => !mappedRemoteIds.has(a.id),
  ).length;
  const totalTracking = portfolio.trackingAccounts.length;
  const mappedCount = totalTracking - unmappedCount;

  return (
    <details className="border-subtle rounded-lg border">
      <summary className="flex cursor-pointer items-center justify-between px-3 py-2.5 select-none">
        <span className="text-muted text-xs font-medium">
          Tracking Account Mappings
        </span>
        <SectionSummaryRow>
          <SectionSummaryBadge
            value={mappedCount}
            label="mapped"
            tone="green"
          />
          {unmappedCount > 0 && (
            <SectionSummaryBadge
              value={unmappedCount}
              label="unmapped"
              tone="amber"
            />
          )}
        </SectionSummaryRow>
      </summary>
      <div className="space-y-2 px-3 pb-3">
        {/* Existing mappings */}
        {portfolio.existingMappings.length > 0 && (
          <div className="space-y-0.5">
            {portfolio.existingMappings.map((m, i) => {
              // Cash/Credit Card map to on-budget accounts, found only in
              // allAccounts, so fall back to it for a real name.
              const tracking =
                portfolio.trackingAccounts.find(
                  (a) => a.id === m.remoteAccountId,
                ) ??
                portfolio.allAccounts.find((a) => a.id === m.remoteAccountId);
              const direction = linkDirection(m);
              // The other direction an older version saved on this link: shown as
              // saved, and a click sets the link's own.
              const oldDirection = API_SYNC_DIRECTION_VALUES.find(
                (d) => d === m.syncDirection && d !== direction,
              );
              return (
                <div
                  // remoteAccountId included: many Cash/Credit Card rows
                  // legitimately share the same localId+localName, so that
                  // pair alone isn't a unique key here.
                  key={`${m.localId ?? ""}|${m.localName}|${m.remoteAccountId}`}
                  className="flex items-center gap-1.5 rounded bg-green-50 px-2 py-1 text-xs"
                >
                  <Badge
                    color="green"
                    size="sm"
                    case="normal"
                    className="whitespace-nowrap"
                  >
                    Mapped
                  </Badge>
                  <span className="text-secondary flex-1 truncate">
                    {mappedLocalLabel(m, portfolio)}
                  </span>
                  <span className="text-faint">&rarr;</span>
                  <span className="text-muted flex-1 truncate">
                    {tracking?.name ?? m.remoteAccountId.slice(0, 12) + "..."}
                  </span>
                  <SyncDirectionChip
                    direction={oldDirection ?? direction}
                    onChange={
                      oldDirection &&
                      (() =>
                        updateMappingsMut.mutate({
                          service,
                          mappings: mappingsWithTypedIds(
                            portfolio.existingMappings.map((em, j) =>
                              j === i
                                ? { ...em, syncDirection: direction }
                                : em,
                            ),
                          ),
                        }))
                    }
                    disabled={updateMappingsMut.isPending}
                  />
                  {tracking && (
                    <span className="text-faint text-caption whitespace-nowrap tabular-nums">
                      {formatCurrency(tracking.balance)}
                    </span>
                  )}
                  <TextAction
                    tone="danger"
                    aria-label="Remove link"
                    onClick={() => {
                      const updated = portfolio.existingMappings.filter(
                        (_, j) => j !== i,
                      );
                      updateMappingsMut.mutate({
                        service,
                        mappings: mappingsWithTypedIds(updated),
                      });
                    }}
                  >
                    &times;
                  </TextAction>
                </div>
              );
            })}
          </div>
        )}

        {renderRollupSummary(portfolio)}

        {/* Unmapped tracking accounts */}
        {renderUnmappedTracking(
          portfolio,
          mappedRemoteIds,
          createAssetAndMapMut,
          service,
          updateMappingsMut,
        )}

        {/* Add new mapping */}
        <div className="border-subtle flex flex-wrap items-end gap-1 border-t pt-2">
          <div className="min-w-[100px] flex-1">
            <label className="text-caption text-muted mb-0.5 block font-medium">
              Ledgr Account
            </label>
            <select
              aria-label="Ledgr Account"
              value={newPortfolioLocal}
              onChange={(e) => setNewPortfolioLocal(e.target.value)}
              className="text-label border-strong bg-surface-primary w-full rounded border px-1 py-1"
            >
              <option value="">Select...</option>
              {renderLocalAccountOptions(portfolio)}
            </select>
          </div>
          <div className="min-w-[100px] flex-1">
            <label className="text-caption text-muted mb-0.5 block font-medium">
              {newPortfolioIsCashOrCredit ? "Account" : "Tracking Account"}
            </label>
            <select
              aria-label={
                newPortfolioIsCashOrCredit ? "Account" : "Tracking Account"
              }
              value={newPortfolioRemote}
              onChange={(e) => setNewPortfolioRemote(e.target.value)}
              className="text-label border-strong bg-surface-primary w-full rounded border px-1 py-1"
            >
              <option value="">Select...</option>
              {renderRemoteAccountOptions(
                newPortfolioIsCashOrCredit,
                portfolio,
                newPortfolioLocal,
              )}
            </select>
          </div>
          <div className="w-16">
            <label className="text-caption text-muted mb-0.5 block font-medium">
              Dir
            </label>
            <div className="text-label border-strong bg-surface-sunken text-faint w-full rounded border px-1 py-1">
              {!newPortfolioLocal
                ? "—"
                : newPortfolioDirection === "push"
                  ? "Push"
                  : "Pull"}
            </div>
          </div>
          <Button
            size="sm"
            onClick={() => {
              if (!newPortfolioLocal || !newPortfolioRemote) return;
              const updated = [
                ...portfolio.existingMappings,
                {
                  ...pickedAccount(newPortfolioLocal, portfolio),
                  remoteAccountId: newPortfolioRemote,
                  syncDirection: newPortfolioDirection,
                },
              ];
              updateMappingsMut.mutate({
                service,
                mappings: mappingsWithTypedIds(updated),
              });
              setNewPortfolioLocal("");
              setNewPortfolioRemote("");
            }}
            disabled={
              !newPortfolioLocal ||
              !newPortfolioRemote ||
              updateMappingsMut.isPending
            }
          >
            Add
          </Button>
        </div>
      </div>
    </details>
  );
}
