"use client";

/** Client content for the Assets page — prefetched by page.tsx. */
import { WarningBox } from "@/components/ui/warning-lines";
import { useState } from "react";
import { Skeleton, SkeletonChart } from "@/components/ui/skeleton";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { Button } from "@/components/ui/button";
import { AddToggle } from "@/components/ui/add-toggle";
import { DeleteRowButton } from "@/components/ui/delete-row-button";
import { FormInput } from "@/components/forms";
import { useToday } from "@/lib/hooks/use-today";
import { trpc } from "@/lib/trpc";
import { isAdmin, useUser } from "@/lib/context/user-context";
import { Card, Metric } from "@/components/ui/card";
import { AssetFigureEdit } from "./asset-figure-edit";
import { currencyOrDash, formatCurrency } from "@/lib/utils/format";
import { enteredCash } from "@/lib/pure/net-worth/net-worth";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { EMPTY_PAGE_LINKS } from "@/lib/config/display-labels/empty-pages";
import { HelpTip } from "@/components/ui/help-tip";
import { SyncBadge } from "@/components/net-worth/sync-badge";
import { useYearEndTargetingInput } from "@/lib/hooks/use-year-end-targeting";
import Link from "next/link";

function ExternalLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="text-caption ml-1.5 inline-flex items-center gap-0.5 text-blue-600 hover:text-blue-700"
      title={label}
    >
      <svg
        aria-hidden="true"
        className="h-3 w-3"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={2}
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
        />
      </svg>
    </Link>
  );
}

export function AssetsContent() {
  // Every save on this page is admin-only.
  const canEdit = isAdmin(useUser());
  const currentYear = useToday().getFullYear();
  const targeting = useYearEndTargetingInput();
  const summary = trpc.assets.computeSummary.useQuery(targeting);
  const { data } = summary;
  const utils = trpc.useUtils();

  const [addingAsset, setAddingAsset] = useState(false);
  const [newAssetName, setNewAssetName] = useState("");
  const [newAssetValue, setNewAssetValue] = useState("");

  const invalidateAll = () => {
    utils.assets.invalidate();
    utils.historical.invalidate();
    utils.netWorth.invalidate();
  };

  const updateMutation = trpc.assets.updateAsset.useMutation({
    onSuccess: invalidateAll,
  });
  const upsertOAMutation = trpc.assets.upsertOtherAsset.useMutation({
    onSuccess: () => {
      invalidateAll();
      setAddingAsset(false);
      setNewAssetName("");
      setNewAssetValue("");
    },
  });
  const deleteOAMutation = trpc.assets.deleteOtherAsset.useMutation({
    onSuccess: invalidateAll,
  });

  if (queryPending(summary)) {
    return (
      <QueryBoundary
        query={summary}
        what="asset data"
        fallback={
          <div className="space-y-4">
            <Skeleton className="h-8 w-1/3" />
            <SkeletonChart height={256} />
          </div>
        }
      />
    );
  }

  if (!data || data.history.length === 0) {
    return (
      <div>
        <PageHeader title="Assets" />
        <EmptyState
          message="No asset data available yet."
          link={EMPTY_PAGE_LINKS.snapshot}
        />
      </div>
    );
  }

  const { current } = data;
  const apiLabel =
    current.activeBudgetApi !== "none" ? current.activeBudgetApi : "";

  return (
    <div>
      <PageHeader title="Assets" />
      <WarningBox warnings={data.warnings} className="mb-6" />
      {/* Summary cards — headline metrics only, no detail duplication */}
      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card
          title={
            <>
              Non-Investment Assets{" "}
              <HelpTip text="Cash, home value and other assets, before the mortgage. Investment accounts are on Net Worth." />
            </>
          }
        >
          <Metric
            value={formatCurrency(current.totalAssets)}
            label={`${currentYear} (YTD)`}
          />
        </Card>
        <Card
          title={
            <>
              Cash <HelpTip text="Liquid cash across all on-budget accounts" />
            </>
          }
        >
          <Metric
            value={currencyOrDash(enteredCash(current))}
            label={
              current.cashSource !== "manual"
                ? `Synced from ${apiLabel.toUpperCase()}`
                : current.cashEntered
                  ? "Manual entry"
                  : "Not entered"
            }
          />
        </Card>
        {current.hasHouse ? (
          <Card
            title={
              <>
                House Equity{" "}
                <HelpTip text="Home value minus mortgage balance" />
              </>
            }
            href="/house"
          >
            <Metric
              value={formatCurrency(current.houseEquity)}
              label={`${formatCurrency(current.houseValue)} value − ${formatCurrency(current.mortgageBalance)} mortgage`}
            />
          </Card>
        ) : (
          <Card
            title={
              <>
                Other Assets{" "}
                <HelpTip text="Non-investment assets like vehicles, jewelry" />
              </>
            }
          >
            <Metric
              value={formatCurrency(current.otherAssetsTotal)}
              label={`${current.otherAssetItems.length} item${current.otherAssetItems.length !== 1 ? "s" : ""} tracked`}
            />
          </Card>
        )}
      </div>

      {/* Unified Asset Breakdown — single card with all editable line items */}
      <Card
        title={
          <>
            Asset Breakdown{" "}
            <HelpTip text="All non-investment assets for the current year. Click any value with a pencil icon to edit it." />
          </>
        }
        className="mb-6"
      >
        <div className="space-y-4 text-sm">
          {/* Cash section */}
          <div>
            <h4 className="text-faint mb-1 text-xs font-semibold tracking-wide uppercase">
              Cash
            </h4>
            <div className="border-subtle flex items-center justify-between border-b py-1.5">
              <span className="text-muted">
                Liquid Cash
                {current.cashSource !== "manual" && (
                  <SyncBadge source={apiLabel} />
                )}
              </span>
              {current.cashSource === "manual" ? (
                <AssetFigureEdit
                  canEdit={canEdit}
                  value={enteredCash(current)}
                  onSave={(cash) =>
                    updateMutation.mutate({
                      year: currentYear,
                      fields: { cash },
                    })
                  }
                />
              ) : (
                <span className="font-medium">
                  {formatCurrency(current.cash)}
                </span>
              )}
            </div>
          </div>

          {/* Property section — only if house exists */}
          {current.hasHouse && (
            <div>
              <h4 className="text-faint mb-1 text-xs font-semibold tracking-wide uppercase">
                Property
                <ExternalLink href="/house" label="Manage on House page" />
              </h4>
              <div className="border-subtle flex items-center justify-between border-b py-1.5">
                <span className="text-muted">
                  Home Value
                  {current.houseValueSynced && <SyncBadge source={apiLabel} />}
                </span>
                {!current.houseValueSynced ? (
                  <AssetFigureEdit
                    canEdit={canEdit}
                    value={current.houseValue}
                    onSave={(houseValue) =>
                      updateMutation.mutate({
                        year: currentYear,
                        fields: { houseValue },
                      })
                    }
                  />
                ) : (
                  <span className="font-medium">
                    {formatCurrency(current.houseValue)}
                  </span>
                )}
              </div>
              <div className="border-subtle flex items-center justify-between border-b py-1.5">
                <span className="text-muted">
                  Mortgage Balance
                  {current.mortgageSynced && (
                    <SyncBadge
                      source={current.mortgageFromFeed ? "simplefin" : apiLabel}
                    />
                  )}
                  <ExternalLink
                    href="/liabilities"
                    label="Manage on Liabilities page"
                  />
                </span>
                <span className="font-medium text-red-600">
                  −{formatCurrency(current.mortgageBalance)}
                </span>
              </div>
              <div className="text-faint flex items-center justify-between py-1 text-xs">
                <span>Equity</span>
                <span className="text-secondary font-medium">
                  {formatCurrency(current.houseEquity)}
                </span>
              </div>
              {current.homeImprovements > 0 && (
                <div className="border-subtle flex items-center justify-between border-t py-1.5">
                  <span className="text-muted">
                    Home Improvements (not in Equity)
                    <ExternalLink href="/house" label="Manage on House page" />
                  </span>
                  <span className="font-medium">
                    {formatCurrency(current.homeImprovements)}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Other Assets section */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <h4 className="text-faint text-xs font-semibold tracking-wide uppercase">
                Other Assets
              </h4>
              {canEdit && (
                <AddToggle adding={addingAsset} setAdding={setAddingAsset} />
              )}
            </div>

            {current.otherAssetItems.length === 0 && !addingAsset && (
              <p className="text-faint py-2 text-xs italic">
                No other assets tracked.
                {canEdit &&
                  ' Click "+ Add" to track vehicles, jewelry, or other valuables.'}
              </p>
            )}

            {current.otherAssetItems.map((item) => (
              <div
                key={item.id}
                className="group border-subtle flex items-center justify-between border-b py-1.5"
              >
                <div className="min-w-0 flex-1">
                  <span className="text-muted">
                    {item.name}
                    {item.synced && <SyncBadge source={apiLabel} />}
                  </span>
                  {item.note && !item.synced && (
                    <p className="text-caption text-faint truncate">
                      {item.note}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  {item.synced ? (
                    <span className="font-medium">
                      {formatCurrency(item.value)}
                    </span>
                  ) : (
                    <AssetFigureEdit
                      canEdit={canEdit}
                      value={item.value}
                      onSave={(value) =>
                        upsertOAMutation.mutate({
                          name: item.name,
                          year: currentYear,
                          value,
                        })
                      }
                    />
                  )}
                  {canEdit && !item.synced && (
                    <DeleteRowButton
                      label={`Remove ${item.name}`}
                      onDelete={() => deleteOAMutation.mutate({ id: item.id })}
                    />
                  )}
                </div>
              </div>
            ))}

            {/* Add form */}
            {addingAsset && (
              <div className="mt-1 flex items-center gap-2 border-t py-2">
                <FormInput
                  aria-label="Asset name"
                  type="text"
                  value={newAssetName}
                  onChange={(e) => setNewAssetName(e.target.value)}
                  placeholder="Asset name"
                  className="flex-1 text-xs"
                  autoFocus
                />
                <div className="w-24 shrink-0">
                  <FormInput
                    aria-label="Asset value"
                    type="number"
                    value={newAssetValue}
                    onChange={(e) => setNewAssetValue(e.target.value)}
                    placeholder="Value"
                    className="text-xs"
                  />
                </div>
                <Button
                  size="xs"
                  onClick={() => {
                    if (newAssetName.trim() && newAssetValue) {
                      upsertOAMutation.mutate({
                        name: newAssetName.trim(),
                        year: currentYear,
                        value: Number(newAssetValue),
                      });
                    }
                  }}
                  disabled={!newAssetName.trim() || !newAssetValue}
                >
                  Save
                </Button>
              </div>
            )}

            {current.otherAssetItems.length > 0 && (
              <div className="text-faint flex items-center justify-between py-1 text-xs">
                <span>Subtotal</span>
                <span className="text-secondary font-medium">
                  {formatCurrency(current.otherAssetsTotal)}
                </span>
              </div>
            )}
          </div>

          {/* Grand total */}
          <div className="border-strong flex items-center justify-between border-t-2 py-2 font-semibold">
            <span>Non-Investment Assets (before mortgage)</span>
            <span>{formatCurrency(current.totalAssets)}</span>
          </div>
        </div>
      </Card>
    </div>
  );
}
