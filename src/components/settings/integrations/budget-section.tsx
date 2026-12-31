"use client";

/**
 * Budget-category-matching section of the integrations preview panel: expand state, manual
 * overrides (budgetItemId -> apiCategoryId) and link selects. Linking an API category to a
 * sinking-fund goal goes through the parent's `onLinkSavings` callback.
 */
import React, { useState } from "react";
import { formatCurrency } from "@/lib/utils/format";
import {
  takesNewLink,
  type ApiCategoryOption,
  type BudgetMatch,
  type PreviewData,
  type Service,
} from "../integrations-types";
import { StatusBadge, StoredLinkNote } from "../integrations-status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TextAction } from "@/components/ui/text-action";
import {
  SectionSummaryBadge,
  SectionSummaryRow,
} from "./section-summary-badge";
import { ApiCategorySelect } from "../integrations-api-category-select";
import { useIntegrationBudgetMutations } from "./use-integration-budget-mutations";
import { SyncDirectionChip } from "./sync-direction-chip";

type Props = {
  service: Service;
  budget: NonNullable<PreviewData["budget"]>;
  savings: PreviewData["savings"];
  allApiCats: ApiCategoryOption[];
  onLinkSavings: (goalId: number, apiCategoryId: string) => void;
  onCreateSavingsGoalFromApi: (apiCat: {
    id: string;
    name: string;
  }) => Promise<void>;
  /**
   * Queued savings-section overrides, counted in the "Apply all suggested matches" button's total
   * (both sections' suggestions + overrides), though the button applies only budget links.
   */
  savingsOverrideCount: number;
};

export function BudgetSection({
  service,
  budget,
  savings,
  allApiCats,
  onLinkSavings,
  onCreateSavingsGoalFromApi,
  savingsOverrideCount,
}: Props) {
  const {
    linkBudget: linkBudgetMut,
    unlinkBudget: unlinkBudgetMut,
    createItem: createItemMut,
    skipCategory: skipCategoryMut,
    unskipCategory: unskipCategoryMut,
    renameBudgetToApi: renameBudgetToApiMut,
    renameBudgetApiName: renameBudgetApiNameMut,
    moveBudgetToApiGroup: moveBudgetToApiGroupMut,
    setBudgetSyncDir: setBudgetSyncDirMut,
  } = useIntegrationBudgetMutations();

  const [expandedBudget, setExpandedBudget] = useState(false);
  const [creatingSavingsFor, setCreatingSavingsFor] = useState<string | null>(
    null,
  );
  const [budgetOverrides, setBudgetOverrides] = useState<
    Record<number, string>
  >({});
  // For linking unmatched API cats to existing Ledgr items: apiCategoryId -> "budget:123" or "savings:45"
  const [apiToExisting, setApiToExisting] = useState<Record<string, string>>(
    {},
  );

  // Apply a single budget match
  const applyBudgetLink = (itemId: number, apiId: string) => {
    const cat = allApiCats.find((c) => c.id === apiId);
    if (!cat) return;
    linkBudgetMut.mutate({
      budgetItemId: itemId,
      service,
      apiCategoryId: apiId,
      apiCategoryName: cat.name,
      syncDirection: "pull",
    });
  };

  // Apply all suggested budget matches + any manual overrides.
  // Deduplicate by itemId so an override never races with its suggestion.
  const applyAllBudgetMatches = () => {
    const map = new Map<number, string>();
    for (const m of budget.matches) {
      if (m.status === "suggested" && m.apiCategoryId) {
        map.set(m.budgetItemId, m.apiCategoryId);
      }
    }
    // Overrides take precedence — written second so they win.
    for (const [k, v] of Object.entries(budgetOverrides)) {
      if (v) map.set(Number(k), v);
    }
    for (const [itemId, apiId] of map) {
      applyBudgetLink(itemId, apiId);
    }
  };

  // Create a Ledgr budget item from an unmatched API category, then link it
  const createFromApi = (apiCat: {
    id: string;
    name: string;
    groupName: string;
  }) => {
    createItemMut.mutate(
      { category: apiCat.groupName, subcategory: apiCat.name },
      {
        onSuccess: (created) => {
          if (created) {
            linkBudgetMut.mutate({
              budgetItemId: created.id,
              service,
              apiCategoryId: apiCat.id,
              apiCategoryName: apiCat.name,
              syncDirection: "pull",
            });
          }
        },
      },
    );
  };

  // Link an unmatched API category to an existing Ledgr budget item
  const linkApiToExisting = (
    apiCatId: string,
    apiCatName: string,
    budgetItemId: number,
  ) => {
    linkBudgetMut.mutate({
      budgetItemId,
      service,
      apiCategoryId: apiCatId,
      apiCategoryName: apiCatName,
      syncDirection: "pull",
    });
  };

  // Set sync direction on every currently-linked item in a set (global "Set
  // all" or a single category group's "Set all").
  const setAllSyncDirection = (
    items: BudgetMatch[],
    dir: "pull" | "push" | "both",
  ) => {
    const linked = items.filter(
      (m) => m.status === "linked" && m.syncDirection !== dir,
    );
    for (const m of linked) {
      setBudgetSyncDirMut.mutate({
        budgetItemId: m.budgetItemId,
        service,
        syncDirection: dir,
      });
    }
  };

  // Unlinked Ledgr items for the "link to existing" dropdown — orphaned and
  // hidden links need exactly the same re-link treatment as never-linked items.
  const unlinkedLedgrItems = budget.matches
    .filter((m) => takesNewLink(m.status))
    .sort((a, b) =>
      `${a.ledgrCategory} ${a.ledgrName}`.localeCompare(
        `${b.ledgrCategory} ${b.ledgrName}`,
      ),
    );

  // Group budget matches by ledgrCategory
  const budgetByCategory = Object.entries(
    budget.matches.reduce<Record<string, BudgetMatch[]>>((acc, m) => {
      (acc[m.ledgrCategory] ??= []).push(m);
      return acc;
    }, {}),
  ).sort(([a], [b]) => a.localeCompare(b));

  const suggestedCount = budget.summary.suggested + savings.summary.suggested;
  const overrideCount =
    Object.values(budgetOverrides).filter(Boolean).length +
    savingsOverrideCount;
  const totalActionable = suggestedCount + overrideCount;

  if (budget.matches.length === 0) return null;

  return (
    <details className="border-subtle group/budget rounded-lg border">
      <summary className="flex cursor-pointer items-center justify-between px-3 py-2.5 select-none">
        <span className="text-muted text-xs font-medium">
          Budget Category Matching
        </span>
        <SectionSummaryRow>
          <SectionSummaryBadge
            value={budget.summary.linked}
            label="linked"
            tone="green"
          />
          <SectionSummaryBadge
            value={budget.summary.suggested}
            label="suggested"
            tone="amber"
          />
          <SectionSummaryBadge
            value={budget.summary.unmatched}
            label="unmatched"
            tone="faint"
          />
          {budget.summary.orphaned > 0 && (
            <SectionSummaryBadge
              value={budget.summary.orphaned}
              label="orphaned"
              tone="red"
            />
          )}
          {budget.summary.hidden > 0 && (
            <SectionSummaryBadge
              value={budget.summary.hidden}
              label="hidden"
              tone="faint"
            />
          )}
          {budget.summary.apiOnly > 0 && (
            <SectionSummaryBadge
              value={budget.summary.apiOnly}
              label="API-only"
              tone="purple"
            />
          )}
        </SectionSummaryRow>
      </summary>
      <div className="space-y-2 px-3 pb-3">
        {/* Inline details toggle for individual items */}
        <div className="flex items-center justify-between">
          <TextAction
            tone="link"
            onClick={() => setExpandedBudget(!expandedBudget)}
          >
            {expandedBudget ? "Hide items" : "Show items"}
          </TextAction>
        </div>

        <div className="text-micro text-faint flex flex-wrap items-center gap-2">
          <span>Sync:</span>
          <span className="text-blue-500">→ pull</span>
          <span className="text-green-500">← push</span>
          <span className="text-purple-500">⇄ both</span>
          <span className="text-faint">|</span>
          <span>Set all:</span>
          {(["pull", "push", "both"] as const).map((dir) => (
            <button
              key={dir}
              onClick={() => setAllSyncDirection(budget.matches, dir)}
              disabled={setBudgetSyncDirMut.isPending}
              className={`rounded px-1 py-0.5 disabled:opacity-50 ${
                dir === "push"
                  ? "text-green-500 hover:bg-green-50"
                  : dir === "both"
                    ? "text-purple-500 hover:bg-purple-50"
                    : "text-blue-500 hover:bg-blue-50"
              }`}
            >
              {dir}
            </button>
          ))}
        </div>

        {/* Apply all button */}
        {totalActionable > 0 && (
          <Button
            size="sm"
            onClick={applyAllBudgetMatches}
            disabled={linkBudgetMut.isPending}
            className="w-full"
          >
            {linkBudgetMut.isPending
              ? "Linking..."
              : `Apply all suggested matches (${suggestedCount + overrideCount})`}
          </Button>
        )}

        {/* Grouped by category */}
        {expandedBudget && (
          <div className="space-y-2">
            {budgetByCategory.map(([category, items]) => {
              const linkedInGroup = items.filter((m) => m.status === "linked");
              return (
                <div key={category}>
                  <div className="mb-0.5 flex items-center gap-1.5">
                    <p className="text-caption text-muted font-semibold tracking-wide uppercase">
                      {category}
                    </p>
                    {linkedInGroup.length > 0 && (
                      <span className="text-micro text-faint flex items-center gap-1">
                        <span>Set all:</span>
                        {(["pull", "push", "both"] as const).map((dir) => (
                          <button
                            key={dir}
                            onClick={() => setAllSyncDirection(items, dir)}
                            disabled={setBudgetSyncDirMut.isPending}
                            className={`rounded px-1 py-0.5 disabled:opacity-50 ${
                              dir === "push"
                                ? "text-green-500 hover:bg-green-50"
                                : dir === "both"
                                  ? "text-purple-500 hover:bg-purple-50"
                                  : "text-blue-500 hover:bg-blue-50"
                            }`}
                          >
                            {dir}
                          </button>
                        ))}
                      </span>
                    )}
                  </div>
                  <div className="space-y-0.5 pl-1">
                    {items.map((m) => (
                      <div
                        key={m.budgetItemId}
                        className="flex min-h-[24px] items-center gap-1 text-xs max-sm:flex-wrap"
                      >
                        <StatusBadge status={m.status} />
                        <span
                          className="text-secondary max-w-[120px] min-w-[80px] truncate"
                          title={m.ledgrName}
                        >
                          {m.ledgrName}
                        </span>
                        <span className="text-faint">&rarr;</span>

                        {m.status === "linked" && (
                          <>
                            <span
                              className="text-muted flex-1 truncate max-sm:min-w-20"
                              title={`${m.apiGroupName} > ${m.apiCategoryName}`}
                            >
                              {m.apiCategoryName}
                            </span>
                            <SyncDirectionChip
                              direction={m.syncDirection ?? "pull"}
                              onChange={(syncDirection) =>
                                setBudgetSyncDirMut.mutate({
                                  budgetItemId: m.budgetItemId,
                                  service,
                                  syncDirection,
                                })
                              }
                              disabled={setBudgetSyncDirMut.isPending}
                            />
                            {(m.nameDrifted || m.categoryDrifted) && (
                              <span className="flex gap-0.5">
                                {m.nameDrifted && (
                                  <Button
                                    variant="secondary"
                                    size="xs"
                                    onClick={() =>
                                      renameBudgetToApiMut.mutate({
                                        budgetItemId: m.budgetItemId,
                                        service,
                                      })
                                    }
                                    disabled={renameBudgetToApiMut.isPending}
                                    className="whitespace-nowrap"
                                    title={`Rename "${m.ledgrName}" → "${m.apiCategoryName}"`}
                                  >
                                    Name
                                  </Button>
                                )}
                                {m.categoryDrifted && m.apiGroupName && (
                                  <Button
                                    variant="secondary"
                                    size="xs"
                                    onClick={() =>
                                      moveBudgetToApiGroupMut.mutate({
                                        budgetItemId: m.budgetItemId,
                                        apiGroupName: m.apiGroupName!,
                                        service,
                                      })
                                    }
                                    disabled={moveBudgetToApiGroupMut.isPending}
                                    className="whitespace-nowrap"
                                    title={`Move from "${m.ledgrCategory}" → "${m.apiGroupName}"`}
                                  >
                                    Group
                                  </Button>
                                )}
                                <Button
                                  variant="secondary"
                                  size="xs"
                                  onClick={() => {
                                    if (m.nameDrifted)
                                      renameBudgetApiNameMut.mutate({
                                        budgetItemId: m.budgetItemId,
                                        service,
                                      });
                                  }}
                                  disabled={renameBudgetApiNameMut.isPending}
                                  className="whitespace-nowrap"
                                  title="Keep Ledgr names"
                                >
                                  Keep
                                </Button>
                              </span>
                            )}
                            <TextAction
                              tone="danger"
                              onClick={() =>
                                unlinkBudgetMut.mutate({
                                  budgetItemId: m.budgetItemId,
                                  service,
                                })
                              }
                              disabled={unlinkBudgetMut.isPending}
                              title="Unlink"
                              aria-label="Unlink"
                            >
                              &times;
                            </TextAction>
                          </>
                        )}

                        {m.status === "suggested" && (
                          <>
                            <span
                              className="flex-1 truncate text-yellow-700"
                              title={`${m.apiGroupName} > ${m.apiCategoryName}`}
                            >
                              {m.apiCategoryName}
                            </span>
                            <TextAction
                              tone="link"
                              onClick={() =>
                                applyBudgetLink(
                                  m.budgetItemId,
                                  m.apiCategoryId!,
                                )
                              }
                              disabled={linkBudgetMut.isPending}
                            >
                              Link
                            </TextAction>
                          </>
                        )}

                        {takesNewLink(m.status) && (
                          <div className="flex-1">
                            <StoredLinkNote
                              status={m.status}
                              name={m.apiCategoryName}
                              categoryId={m.apiCategoryId}
                            />
                            <ApiCategorySelect
                              value={budgetOverrides[m.budgetItemId] ?? ""}
                              options={allApiCats}
                              onChange={(v) =>
                                setBudgetOverrides((prev) => ({
                                  ...prev,
                                  [m.budgetItemId]: v,
                                }))
                              }
                            />
                          </div>
                        )}

                        {m.apiBudgeted != null && (
                          <span className="text-faint text-caption whitespace-nowrap tabular-nums">
                            {formatCurrency(m.apiBudgeted)}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Unmatched API categories — create new or link to existing Ledgr items */}
        {budget.unmatchedApiCategories.length > 0 && (
          <div className="border-subtle space-y-1 border-t pt-2">
            <p className="text-caption text-muted font-medium">
              API categories not in Ledgr (
              {budget.unmatchedApiCategories.length})
            </p>
            <p className="text-caption text-faint">
              Link to an existing Ledgr item, create a new one, or ignore.
            </p>
            <div className="space-y-1">
              {budget.unmatchedApiCategories.map((c) => (
                <div key={c.id} className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-xs max-sm:flex-wrap">
                    <Badge
                      color="purple"
                      size="sm"
                      case="normal"
                      className="whitespace-nowrap"
                    >
                      API only
                    </Badge>
                    <span
                      className="text-muted flex-1 truncate max-sm:min-w-36"
                      title={`${c.groupName} > ${c.name}`}
                    >
                      {c.groupName} &rsaquo; {c.name}
                    </span>
                    {c.budgeted !== 0 && (
                      <span className="text-faint text-caption whitespace-nowrap tabular-nums">
                        {formatCurrency(c.budgeted)}
                      </span>
                    )}
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => createFromApi(c)}
                      disabled={createItemMut.isPending}
                      className="whitespace-nowrap"
                    >
                      + Budget item
                    </Button>
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={async () => {
                        setCreatingSavingsFor(c.id);
                        try {
                          await onCreateSavingsGoalFromApi(c);
                        } finally {
                          setCreatingSavingsFor(null);
                        }
                      }}
                      disabled={creatingSavingsFor === c.id}
                      className="whitespace-nowrap"
                    >
                      + Sinking fund
                    </Button>
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() =>
                        skipCategoryMut.mutate({
                          service,
                          categoryId: c.id,
                        })
                      }
                      disabled={skipCategoryMut.isPending}
                      className="whitespace-nowrap"
                    >
                      Skip
                    </Button>
                  </div>
                  {/* Link to existing budget item or savings goal */}
                  {(unlinkedLedgrItems.length > 0 ||
                    savings.matches.some((m) => takesNewLink(m.status))) && (
                    <div className="flex items-center gap-1 pl-14">
                      <select
                        aria-label={`Link to existing, ${c.groupName} › ${c.name}`}
                        value={apiToExisting[c.id] ?? ""}
                        onChange={(e) =>
                          setApiToExisting((prev) => ({
                            ...prev,
                            [c.id]: e.target.value,
                          }))
                        }
                        className="text-caption bg-surface-primary flex-1 rounded border px-1 py-0.5"
                      >
                        <option value="">Link to existing...</option>
                        {unlinkedLedgrItems.length > 0 && (
                          <optgroup label="Budget Items">
                            {unlinkedLedgrItems.map((item) => (
                              <option
                                key={`b:${item.budgetItemId}`}
                                value={`budget:${item.budgetItemId}`}
                              >
                                {item.ledgrCategory} &rsaquo; {item.ledgrName}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {savings.matches.some((m) =>
                          takesNewLink(m.status),
                        ) && (
                          <optgroup label="Sinking Funds">
                            {savings.matches
                              .filter((m) => takesNewLink(m.status))
                              .map((m) => (
                                <option
                                  key={`s:${m.goalId}`}
                                  value={`savings:${m.goalId}`}
                                >
                                  {m.goalName}
                                </option>
                              ))}
                          </optgroup>
                        )}
                      </select>
                      {apiToExisting[c.id] && (
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => {
                            const val = apiToExisting[c.id]!;
                            if (val.startsWith("budget:")) {
                              linkApiToExisting(
                                c.id,
                                c.name,
                                Number(val.slice(7)),
                              );
                            } else if (val.startsWith("savings:")) {
                              onLinkSavings(Number(val.slice(8)), c.id);
                            }
                          }}
                          disabled={linkBudgetMut.isPending}
                          className="whitespace-nowrap"
                        >
                          Link
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Skipped API categories */}
        {budget.skippedApiCategories.length > 0 && (
          <div className="border-subtle border-t pt-2">
            <details className="group">
              <summary className="text-caption text-faint hover:text-secondary cursor-pointer font-medium">
                Skipped ({budget.skippedApiCategories.length})
              </summary>
              <div className="mt-1 space-y-1">
                {budget.skippedApiCategories.map((c) => (
                  <div key={c.id} className="flex items-center gap-1.5 text-xs">
                    <span className="text-caption bg-surface-sunken text-faint rounded px-1.5 py-0.5 whitespace-nowrap">
                      Skipped
                    </span>
                    <span
                      className="text-faint flex-1 truncate"
                      title={`${c.groupName} > ${c.name}`}
                    >
                      {c.groupName} &rsaquo; {c.name}
                    </span>
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() =>
                        unskipCategoryMut.mutate({
                          service,
                          categoryId: c.id,
                        })
                      }
                      disabled={unskipCategoryMut.isPending}
                      className="whitespace-nowrap"
                    >
                      Restore
                    </Button>
                  </div>
                ))}
              </div>
            </details>
          </div>
        )}
      </div>
    </details>
  );
}
