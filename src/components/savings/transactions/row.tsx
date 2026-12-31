/** The All Transactions table's row cells. */
import type { Dispatch, KeyboardEvent, SetStateAction } from "react";
import { CheckCircle2 } from "lucide-react";
import { HelpTip } from "@/components/ui/help-tip";
import { Badge } from "@/components/ui/badge";
import { CellButton } from "@/components/ui/cell-button";
import { TextAction } from "@/components/ui/text-action";
import { formatCurrency, formatDate } from "@/lib/utils/format";
import {
  occurrenceKey,
  type PlannedTransaction,
  type PlannedTxId,
} from "@/lib/pure/savings/savings-projection";
import type { GoalProjection } from "../types";

export interface EditForm {
  goalId: number;
  transactionDate: string;
  description: string;
  amount: string;
  isRecurring: boolean;
  recurrenceMonths: number;
}

export type ActiveCellField =
  "goalId" | "transactionDate" | "description" | "amount";

/** One row's edit in place: whether it can be edited, the open cell, its form and the handlers that end it. */
export type RowEdit = {
  editable: boolean;
  edit: (field: ActiveCellField) => (() => void) | undefined;
  isCellActive: (txId: PlannedTxId, field: ActiveCellField) => boolean;
  editForm: EditForm | null;
  setEditForm: Dispatch<SetStateAction<EditForm | null>>;
  handlers: { onBlur: () => void; onKeyDown: (e: KeyboardEvent) => void };
};

export function balanceAfterCell(
  isTransfer: boolean,
  getBalanceAfter: (goalId: number, dateStr: string) => number | undefined,
  tx: PlannedTransaction,
) {
  // Transfer rows show one leg (deduped by transferPairId), so a
  // per-fund balance would be ambiguous; suppress it.
  if (isTransfer)
    return (
      <td className="text-faint/40 px-3 py-2 text-right text-xs tabular-nums">
        —
      </td>
    );
  const balance = getBalanceAfter(tx.goalId, tx.transactionDate);
  if (balance === undefined)
    return (
      <td className="text-faint/40 px-3 py-2 text-right text-xs tabular-nums">
        —
      </td>
    );
  return (
    <td
      className={`px-3 py-2 text-right text-xs font-medium whitespace-nowrap tabular-nums ${
        balance < 0 ? "text-red-500" : "text-muted"
      }`}
    >
      {formatCurrency(balance)}
    </td>
  );
}

export function ActionsCell({
  canEdit,
  tx,
  settledOccurrences,
  openForMonths,
  settleTx,
  tableLocked,
  isRuleRow,
  isTransfer,
  deleteTransfer,
  deleteTx,
}: {
  canEdit: boolean | undefined;
  tx: PlannedTransaction;
  settledOccurrences: Set<string>;
  /** Months since the planned date, when that is long enough to ask about. */
  openForMonths: number | null;
  settleTx: {
    mutate: (input: {
      plannedTxId: PlannedTxId;
      occurrenceMonth: string;
    }) => void;
    isPending: boolean;
  };
  tableLocked: boolean;
  isRuleRow: boolean;
  isTransfer: boolean;
  deleteTransfer: {
    mutate: (input: { transferPairId: string }) => void;
    isPending: boolean;
  };
  deleteTx: { mutate: (input: { id: number }) => void; isPending: boolean };
}) {
  const { id } = tx;
  return (
    <>
      {/* Actions */}
      {canEdit !== false && (
        <td className="px-3 py-2">
          <div className="flex items-center justify-end gap-2">
            {!tx.isRecurring &&
              (settledOccurrences.has(
                occurrenceKey(tx.id, tx.transactionDate.slice(0, 7)),
              ) ? (
                <span
                  title="Settled — excluded from projections"
                  className="text-green-600"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                </span>
              ) : (
                <>
                  {openForMonths !== null && (
                    <span
                      title="No matching real activity was found — settle it if it happened, or delete it if it didn't"
                      className="text-caption whitespace-nowrap text-amber-600"
                    >
                      {openForMonths}mo ago — still open?
                    </span>
                  )}
                  <TextAction
                    tone="link"
                    onClick={() =>
                      settleTx.mutate({
                        plannedTxId: tx.id,
                        occurrenceMonth: tx.transactionDate.slice(0, 7),
                      })
                    }
                    disabled={settleTx.isPending}
                    title="Mark settled — this happened, exclude it from future projections"
                  >
                    Settle
                  </TextAction>
                </>
              ))}
            {!tableLocked && !isRuleRow && typeof id === "number" && (
              <TextAction
                tone="danger"
                onClick={() =>
                  isTransfer && tx.transferPairId
                    ? deleteTransfer.mutate({
                        transferPairId: tx.transferPairId,
                      })
                    : deleteTx.mutate({ id })
                }
                disabled={deleteTx.isPending || deleteTransfer.isPending}
                aria-label={
                  isTransfer ? "Delete transfer (both sides)" : "Delete"
                }
              >
                ×
              </TextAction>
            )}
          </div>
        </td>
      )}
    </>
  );
}

export function AmountCells({
  rowEdit,
  isTransfer,
  tx,
  getBalanceAfter,
}: {
  rowEdit: RowEdit;
  isTransfer: boolean;
  tx: PlannedTransaction;
  getBalanceAfter: (goalId: number, dateStr: string) => number | undefined;
}) {
  const { editable, edit, isCellActive, editForm, setEditForm, handlers } =
    rowEdit;
  return (
    <>
      {/* Amount */}
      <td
        className={`px-3 py-2 text-right font-medium whitespace-nowrap tabular-nums ${editable ? "cursor-pointer" : ""} ${
          isTransfer
            ? "text-blue-500"
            : tx.amount < 0
              ? "text-red-500"
              : "text-green-600"
        }`}
        onClick={edit("amount")}
      >
        {isCellActive(tx.id, "amount") && editForm ? (
          <input
            aria-label="Amount"
            autoFocus
            type="number"
            min="0"
            step="0.01"
            value={editForm.amount}
            onChange={(e) =>
              setEditForm({ ...editForm, amount: e.target.value })
            }
            onBlur={handlers.onBlur}
            onKeyDown={handlers.onKeyDown}
            className="border-default bg-surface-primary text-primary w-24 rounded border px-1.5 py-0.5 text-right text-xs tabular-nums focus:ring-1 focus:ring-blue-500 focus:outline-none"
          />
        ) : isTransfer ? (
          formatCurrency(Math.abs(tx.amount))
        ) : (
          <CellButton enabled={editable}>
            {`${tx.amount < 0 ? "−" : "+"}${formatCurrency(Math.abs(tx.amount))}`}
          </CellButton>
        )}
      </td>

      {/* Balance after — end-of-month projected balance for this fund */}
      {balanceAfterCell(isTransfer, getBalanceAfter, tx)}

      {/* Recurring */}
      <td className="text-faint px-3 py-2 text-center">
        {tx.isRecurring ? (
          <span className="text-caption">every {tx.recurrenceMonths}mo</span>
        ) : (
          <span className="text-caption text-faint/40">—</span>
        )}
      </td>
    </>
  );
}

export function DateAndDescriptionCells({
  rowEdit,
  tx,
  isTransfer,
  isRuleRow,
}: {
  rowEdit: RowEdit;
  tx: PlannedTransaction;
  isTransfer: boolean;
  isRuleRow: boolean;
}) {
  const { editable, edit, isCellActive, editForm, setEditForm, handlers } =
    rowEdit;
  return (
    <>
      {/* Date */}
      <td
        className={`text-muted px-3 py-2 whitespace-nowrap tabular-nums ${editable ? "cursor-pointer" : ""}`}
        onClick={edit("transactionDate")}
      >
        {isCellActive(tx.id, "transactionDate") && editForm ? (
          <input
            aria-label="Date"
            autoFocus
            type="date"
            value={editForm.transactionDate}
            onChange={(e) =>
              setEditForm({
                ...editForm,
                transactionDate: e.target.value,
              })
            }
            onBlur={handlers.onBlur}
            onKeyDown={handlers.onKeyDown}
            className="border-default bg-surface-primary text-primary rounded border px-1.5 py-0.5 text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none"
          />
        ) : (
          <CellButton enabled={editable}>
            {formatDate(new Date(tx.transactionDate + "T00:00:00"), "short")}
          </CellButton>
        )}
      </td>

      {/* Description */}
      <td
        className={`text-muted px-3 py-2 ${editable ? "cursor-pointer" : ""}`}
        onClick={edit("description")}
      >
        {isCellActive(tx.id, "description") && editForm ? (
          <input
            aria-label="Description"
            autoFocus
            type="text"
            value={editForm.description}
            onChange={(e) =>
              setEditForm({
                ...editForm,
                description: e.target.value,
              })
            }
            onBlur={handlers.onBlur}
            onKeyDown={handlers.onKeyDown}
            className="border-default bg-surface-primary text-primary w-full rounded border px-1.5 py-0.5 text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none"
          />
        ) : (
          <CellButton enabled={editable}>
            {isTransfer && (
              <Badge color="blue" case="normal" className="mr-1.5">
                transfer
              </Badge>
            )}
            {isRuleRow && (
              <Badge color="purple" case="normal" className="mr-1.5">
                extra paycheck
              </Badge>
            )}
            {tx.description}
          </CellButton>
        )}
      </td>
    </>
  );
}

export function FundCell({
  rowEdit,
  tx,
  fundColorMap,
  goalProjections,
  isTransfer,
  fundNameMap,
  fromLeg,
  toLeg,
  color,
  name,
}: {
  rowEdit: RowEdit;
  tx: PlannedTransaction;
  fundColorMap: Map<number, string | undefined>;
  goalProjections: GoalProjection[];
  isTransfer: boolean;
  fundNameMap: Map<number, string>;
  fromLeg: PlannedTransaction | null;
  toLeg: PlannedTransaction | null;
  color: string | undefined;
  name: string;
}) {
  const { editable, edit, isCellActive, editForm, setEditForm, handlers } =
    rowEdit;
  return (
    <>
      {/* Fund */}
      <td
        className={`px-3 py-2 whitespace-nowrap ${editable ? "cursor-pointer" : ""}`}
        onClick={edit("goalId")}
      >
        {isCellActive(tx.id, "goalId") && editForm ? (
          <div className="inline-flex items-center gap-1.5">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{
                backgroundColor: fundColorMap.get(editForm.goalId),
              }}
            />
            <select
              aria-label="Fund"
              autoFocus
              value={editForm.goalId}
              onChange={(e) =>
                setEditForm({
                  ...editForm,
                  goalId: Number(e.target.value),
                })
              }
              onBlur={handlers.onBlur}
              onKeyDown={handlers.onKeyDown}
              className="border-default bg-surface-primary text-primary rounded border px-1.5 py-0.5 text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none"
            >
              {goalProjections.map((gp) => (
                <option key={gp.goalId} value={gp.goalId}>
                  {gp.name}
                </option>
              ))}
            </select>
          </div>
        ) : isTransfer ? (
          <span className="text-caption inline-flex items-center gap-1">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{
                backgroundColor: fundColorMap.get(fromLeg?.goalId ?? 0),
              }}
            />
            <span className="text-muted">
              {fundNameMap.get(fromLeg?.goalId ?? 0) ?? "?"}
            </span>
            <span className="text-faint">→</span>
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{
                backgroundColor: fundColorMap.get(toLeg?.goalId ?? 0),
              }}
            />
            <span className="text-muted">
              {fundNameMap.get(toLeg?.goalId ?? 0) ?? "?"}
            </span>
          </span>
        ) : (
          <CellButton enabled={editable}>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: color }}
              />
              <span className="text-secondary font-medium">{name}</span>
            </span>
          </CellButton>
        )}
      </td>
    </>
  );
}

export function TransactionsTableHead({
  canEdit,
}: {
  canEdit: boolean | undefined;
}) {
  return (
    <thead className="sticky top-0 z-10">
      <tr className="bg-surface-sunken border-b">
        <th className="text-muted px-3 py-2 text-left font-medium whitespace-nowrap">
          Fund
        </th>
        <th className="text-muted px-3 py-2 text-left font-medium whitespace-nowrap">
          Date
        </th>
        <th className="text-muted px-3 py-2 text-left font-medium">
          Description
        </th>
        <th className="text-muted px-3 py-2 text-right font-medium whitespace-nowrap">
          Amount
        </th>
        <th
          className="text-muted px-3 py-2 text-right font-medium whitespace-nowrap"
          title="Projected end-of-month balance for this fund — includes contributions, recurring expenses, and month changes (matches the Goals table)"
        >
          After
        </th>
        <th className="text-muted px-3 py-2 text-center font-medium whitespace-nowrap">
          Recurring
        </th>
        {canEdit !== false && (
          <th className="text-muted px-3 py-2 text-right font-medium whitespace-nowrap">
            <span className="inline-flex items-center">
              Settled
              <HelpTip
                lines={[
                  "Once a planned deposit or withdrawal has actually happened, settle it instead of deleting it.",
                  "Settling excludes it from future balance projections — your synced balance already reflects the real activity — while keeping the row for your records.",
                  "Never automatic: for budget-linked funds a banner may suggest likely-settled items based on real account activity, but nothing settles without a click.",
                ]}
                maxWidth={260}
              />
            </span>
          </th>
        )}
      </tr>
    </thead>
  );
}
