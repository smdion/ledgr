"use client";

import React from "react";
import { formatCurrency } from "@/lib/utils/format";
import { IconButton } from "@/components/ui/button";
import { TextAction } from "@/components/ui/text-action";
import { BudgetItemRow } from "./budget-item-row";
import { AddItemForm } from "./add-item-form";
import { CountsAsSelect, type CountsAsChoice } from "./counts-as-controls";
import type { RawItem } from "./types";
import {
  TABLE_FIXED_CELL,
  TABLE_FIXED_NAME,
} from "@/components/ui/table-frame";

/** The row's handlers and add-item state, which the table takes as its rowHandlers. */
export type BudgetRowActions = {
  getDraft: (id: number, colIndex: number, original: number) => number;
  onToggleItemEssential: (id: number, isEssential: boolean) => void;
  onToggleCategoryEssential: (category: string, isEssential: boolean) => void;
  onMoveItem: (id: number, newCategory: string) => void;
  onDeleteItem: (id: number) => void;
  onConvertToGoal?: (id: number, name: string) => void;
  onReorderItem: (id: number, direction: "up" | "down") => void;
  onReorderCategory: (category: string, direction: "up" | "down") => void;
  /** Saves what each line counts as, all in one save. */
  onSetCountsAs: (items: CountsAsChoice[]) => void;
  onAddItem: (
    category: string,
    subcategory: string,
    isEssential: boolean,
  ) => void;
  addItemPending: boolean;
  addingItemToCategory: string | null;
  onSetAddingItemToCategory: (category: string | null) => void;
  matchContribution: (subcategory: string, colIndex?: number) => number | null;
};

type BudgetCategoryRowProps = BudgetRowActions & {
  categoryName: string;
  items: RawItem[];
  numCols: number;
  catTotals: number[];
  editMode: boolean;
  onSetDraft: (id: number, colIndex: number, amount: number) => void;
  isFirstCategory: boolean;
  isLastCategory: boolean;
  addItemError?: { message: string } | null;
  categoryNames: string[];
  activeColumn: number;
  canEdit?: boolean;
  /** The connected budget app; null with none. */
  apiService?: string | null;
  apiActualsMap?: Map<
    number,
    { activity: number; balance: number; budgeted: number }
  >;
  showApiColumn?: boolean;
  nameColWidth?: number;
  /** See BudgetItemRow's amountsOnly prop — same contract, threaded down
   *  to it plus this row's own category-level controls (essential toggle,
   *  reorder, + item), which are ALSO structurally omitted here. */
  amountsOnly?: boolean;
};

export function BudgetCategoryRow({
  categoryName,
  items,
  numCols,
  catTotals,
  editMode,
  getDraft,
  onSetDraft,
  onToggleItemEssential,
  onToggleCategoryEssential,
  onMoveItem,
  onDeleteItem,
  onConvertToGoal,
  onReorderItem,
  onReorderCategory,
  onSetCountsAs,
  isFirstCategory,
  isLastCategory,
  onAddItem,
  addItemPending,
  addItemError,
  categoryNames,
  addingItemToCategory,
  onSetAddingItemToCategory,
  matchContribution,
  activeColumn,
  canEdit = true,
  apiService = null,
  apiActualsMap,
  showApiColumn,
  nameColWidth,
  amountsOnly = false,
}: BudgetCategoryRowProps) {
  // A line linked to a contribution counts as that contribution.
  const ownItems = items.filter((i) => i.contributionAccountId == null);
  const allEssential = items.every((i) => i.isEssential);
  const allDiscretionary = items.every((i) => !i.isEssential);

  return (
    <React.Fragment>
      {/* Category header row */}
      <tr className="bg-surface-elevated border-b">
        <td
          className={`text-primary bg-surface-elevated sticky left-0 z-10 overflow-hidden py-1.5 pr-3 font-semibold ${nameColWidth ? "md:w-(--name-col) md:max-w-(--name-col)" : "md:max-w-[12rem]"} ${TABLE_FIXED_CELL}`}
        >
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            {canEdit && !amountsOnly ? (
              <button
                onClick={() =>
                  onToggleCategoryEssential(categoryName, !allEssential)
                }
                className="touch-target -m-3 flex flex-shrink-0 cursor-pointer items-center justify-center p-3"
                title={`${allEssential ? "Mark all discretionary" : "Mark all essential"} in ${categoryName}`}
              >
                <span
                  className={`h-2.5 w-2.5 rounded-full border-2 transition-colors ${
                    allEssential
                      ? "border-blue-500 bg-blue-500"
                      : allDiscretionary
                        ? "border-purple-400 bg-purple-400"
                        : "border-strong bg-gradient-to-r from-blue-500 to-purple-400"
                  }`}
                />
              </button>
            ) : (
              <span
                className={`h-2.5 w-2.5 flex-shrink-0 rounded-full border-2 ${
                  allEssential
                    ? "border-blue-500 bg-blue-500"
                    : allDiscretionary
                      ? "border-purple-400 bg-purple-400"
                      : "border-strong bg-gradient-to-r from-blue-500 to-purple-400"
                }`}
              />
            )}
            <span
              className={`flex-shrink-0 max-md:min-w-0 max-md:basis-[calc(100%-1.75rem)] md:max-w-[10rem] md:truncate ${TABLE_FIXED_NAME}`}
              title={categoryName}
            >
              {categoryName}
            </span>
            {canEdit && !amountsOnly && editMode && (
              <>
                <IconButton
                  size="xs"
                  onClick={() => onReorderCategory(categoryName, "up")}
                  disabled={isFirstCategory}
                  aria-label="Move category up"
                >
                  ↑
                </IconButton>
                <IconButton
                  size="xs"
                  onClick={() => onReorderCategory(categoryName, "down")}
                  disabled={isLastCategory}
                  aria-label="Move category down"
                >
                  ↓
                </IconButton>
                <TextAction
                  tone="link"
                  onClick={() => {
                    onSetAddingItemToCategory(
                      addingItemToCategory === categoryName
                        ? null
                        : categoryName,
                    );
                  }}
                  title={`Add item to ${categoryName}`}
                >
                  + item
                </TextAction>
              </>
            )}
          </span>
        </td>
        {!amountsOnly && (
          <td className="px-3 py-1.5 max-md:px-1.5">
            {canEdit && ownItems.length > 0 && (
              <CountsAsSelect
                label={`Set all in ${categoryName}`}
                placeholder="Set all…"
                value={null}
                onChoose={(countsAs) =>
                  onSetCountsAs(ownItems.map(({ id }) => ({ id, countsAs })))
                }
              />
            )}
          </td>
        )}
        {catTotals.map((total, i) => (
          <td
            // eslint-disable-next-line react/no-array-index-key -- positional column totals have no stable identity
            key={i}
            className="text-primary px-3 py-1.5 text-right font-semibold tabular-nums"
          >
            {formatCurrency(total)}
          </td>
        ))}
        {showApiColumn && <td />}
      </tr>
      {/* Add item form */}
      {canEdit &&
        !amountsOnly &&
        editMode &&
        addingItemToCategory === categoryName && (
          <AddItemForm
            category={categoryName}
            onAdd={onAddItem}
            onCancel={() => onSetAddingItemToCategory(null)}
            isPending={addItemPending}
            numCols={numCols + 1}
            error={addItemError}
          />
        )}
      {/* Item rows */}
      {items.map((item, index) => (
        <BudgetItemRow
          key={item.id}
          item={item}
          index={index}
          itemsInCategory={items.length}
          numCols={numCols}
          editMode={editMode}
          getDraft={getDraft}
          onSetDraft={onSetDraft}
          onToggleEssential={onToggleItemEssential}
          onMoveItem={onMoveItem}
          onDeleteItem={onDeleteItem}
          onConvertToGoal={onConvertToGoal}
          onReorderItem={onReorderItem}
          onSetCountsAs={onSetCountsAs}
          apiService={apiService}
          categoryNames={categoryNames}
          currentCategory={categoryName}
          contributionMonthly={
            // A linked item shows its own resolved amount (as getCatTotals
            // does); the fuzzy name match is only for items with NO link.
            item.contributionAccountId != null
              ? (item.contribAmounts?.[activeColumn] ??
                item.contribAmount ??
                null)
              : matchContribution(item.subcategory, activeColumn)
          }
          contribStatus={item.contribStatus?.[activeColumn] ?? "ok"}
          canEdit={canEdit}
          apiActual={apiActualsMap?.get(item.id) ?? null}
          showApiColumn={showApiColumn}
          nameColWidth={nameColWidth}
          amountsOnly={amountsOnly}
        />
      ))}
    </React.Fragment>
  );
}
