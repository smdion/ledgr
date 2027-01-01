"use client";

import { BasisCell, BasisTotalCell } from "./basis-cell";
import React from "react";
import {
  currencyOrDash,
  formatCurrency,
  accountDisplayName,
} from "@/lib/utils/format";
import { unrealizedGainOf } from "@/lib/pure/accounts/basis-consistency";
import { sumBy } from "@/lib/utils/math";
import { EditableCell } from "./editable-cell";
import {
  isRollupCategory,
  CASH_BASIS_HELP,
  combineCashBasisGainLoss,
  HISTORY_ROW_HELP,
  HISTORY_ROW_LABEL,
} from "@/lib/config/display-labels";
import {
  isDiscountBasisEmployerContribution,
  tracksCostBasis,
  tracksRothBasis,
} from "@/lib/config/account-types";
import { openChecks } from "@/lib/pure/investments/performance-checks";
import { CheckBadge } from "./check-badge";
import { AccountDifference, GainsBehindLine } from "./row-difference";
import { UncountedNote } from "./uncounted-note";
import { ReturnFigure } from "./return-figure";
import { HelpTip } from "@/components/ui/help-tip";
import { Badge } from "@/components/ui/badge";
import { Tooltip } from "@/components/ui/tooltip";
import {
  FixedColumnNote,
  TABLE_FIXED_CARD,
  TABLE_FIXED_CELL,
} from "@/components/ui/table-frame";
import { gainLossTextColor } from "@/lib/utils/colors";
import type { AccountRow, YearRowProps } from "./types";

/** A row whose account carries Roth basis for at least one person. */
const hasRothBasis = (a: AccountRow) =>
  tracksRothBasis(a.accountType ?? "") && (a.basisByOwner?.length ?? 0) > 0;

export function YearRow({
  row,
  accounts,
  activeAccountCount,
  isExpanded,
  onToggle,
  showAccounts,
  editingCell,
  editValue,
  onStartEdit,
  onEditValueChange,
  onSaveEdit,
  onKeyDown,
  masterAccounts,
  showBasis,
  showUnrealized,
  onlyBasis,
  canEdit = true,
  onOpenNotes,
}: YearRowProps) {
  /** The money in and out, fees and gain of a year, which are missing until someone types one. */
  const typedMoney = (amount: number) =>
    row.nothingTyped ? "—" : formatCurrency(amount);
  const gainColorOf = (gain: number) =>
    row.nothingTyped ? "" : gainLossTextColor(gain, "good");
  // A missing gain has nothing to compare with the balances, on a row or its year's line.
  const comparesGain = !onlyBasis && !row.nothingTyped;
  const gainColor = gainColorOf(row.yearlyGainLoss);
  // Per account, never by category (Brokerage mixes after-tax sub-types). Not on
  // rollups: they blend discount and match employer money, needing a labeled toggle.
  const discountAccountsForYear = accounts.filter((a) =>
    isDiscountBasisEmployerContribution(a.accountType ?? "", a.subType),
  );
  const yearCashBasisAnnotation =
    !isRollupCategory(row.category) &&
    discountAccountsForYear.length > 0 &&
    !row.nothingTyped ? (
      <HelpTip
        text={`${formatCurrency(
          combineCashBasisGainLoss(
            row.yearlyGainLoss,
            sumBy(discountAccountsForYear, (a) => a.employerContributions),
          ),
        )} ${CASH_BASIS_HELP}`}
      />
    ) : undefined;
  // Basis over this year's accounts, not AnnualRow's lifetime (blends account
  // types); on every tab, and only account type decides who carries a basis.
  const costBasisAccountsForYear = accounts.filter((a) =>
    tracksCostBasis(a.accountType ?? ""),
  );
  const masterOf = (a: AccountRow) =>
    masterAccounts.find((m) => m.id === a.performanceAccountId);
  const gainOver = (rows: AccountRow[]) =>
    unrealizedGainOf(
      rows.map((a) => ({
        balance: a.endingBalance,
        costBasis: masterOf(a)?.costBasis,
      })),
    );
  const yearGain = gainOver(costBasisAccountsForYear);
  const yearCostBasis = yearGain?.costBasis ?? null;
  const yearUnrealized = yearGain?.unrealized ?? null;
  const rothBasisAccountsForYear = accounts.filter(hasRothBasis);
  // A rollup adds up its categories, and a row built on read (id -1) isn't stored.
  const isEditable = canEdit && !isRollupCategory(row.category) && row.id >= 0;
  const toCheck = sumBy(accounts, (a) => openChecks(a.checks).length);
  const isEditingAnnual = (field: string) =>
    editingCell?.type === "annual" &&
    editingCell.id === row.id &&
    editingCell.field === field;
  const isEditingAccount = (id: number, field: string) =>
    editingCell?.type === "account" &&
    editingCell.id === id &&
    editingCell.field === field;

  return (
    <>
      <tr
        className={`border-subtle hover:bg-surface-sunken border-b max-md:align-top ${showAccounts && accounts.length > 0 ? "cursor-pointer" : ""}`}
        onClick={showAccounts && accounts.length > 0 ? onToggle : undefined}
      >
        <td className={`px-3 py-2 font-medium ${TABLE_FIXED_CARD}`}>
          <span className="flex items-center gap-2 max-md:flex-wrap">
            {showAccounts && accounts.length > 0 && (
              <svg
                className={`text-faint h-3 w-3 transition-transform ${isExpanded ? "rotate-90" : ""}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9 5l7 7-7 7"
                />
              </svg>
            )}
            {row.year}
            {row.isCurrentYear && (
              <Badge color="blue" className="rounded-full whitespace-nowrap">
                In Progress
              </Badge>
            )}
            {!onlyBasis && toCheck > 0 && (
              <Tooltip content="Figures that don't fit together — expand the year and point at or tap the ⚠ on an account">
                <span className="cursor-help">
                  <Badge color="amber" className="rounded-full">
                    {toCheck} to check
                  </Badge>
                </span>
              </Tooltip>
            )}
            {!onlyBasis && <UncountedNote row={row} />}
            {!onlyBasis && row.holdsHistory && !row.uncountedByAccounts && (
              <Badge
                color="gray"
                className="rounded-full"
                title={HISTORY_ROW_HELP}
              >
                {HISTORY_ROW_LABEL}
              </Badge>
            )}
          </span>
          {comparesGain && (
            <FixedColumnNote>
              <GainsBehindLine accounts={accounts} />
            </FixedColumnNote>
          )}
        </td>
        {!onlyBasis && (
          <>
            <td className="px-3 py-2 text-right">
              {formatCurrency(row.beginningBalance)}
            </td>
            {isEditable ? (
              <EditableCell
                label={`Total Contributions, ${row.year}`}
                value={row.totalContributions}
                formatter={typedMoney}
                isEditing={isEditingAnnual("totalContributions")}
                editValue={editValue}
                onStartEdit={() =>
                  onStartEdit(
                    "annual",
                    row.id,
                    "totalContributions",
                    row.totalContributions,
                  )
                }
                onEditValueChange={onEditValueChange}
                onSaveEdit={onSaveEdit}
                onKeyDown={onKeyDown}
              />
            ) : (
              <td className="px-3 py-2 text-right">
                {typedMoney(row.totalContributions)}
              </td>
            )}
            {isEditable ? (
              <EditableCell
                label={`Employer Match, ${row.year}`}
                value={row.employerContributions}
                formatter={typedMoney}
                isEditing={isEditingAnnual("employerContributions")}
                editValue={editValue}
                onStartEdit={() =>
                  onStartEdit(
                    "annual",
                    row.id,
                    "employerContributions",
                    row.employerContributions,
                  )
                }
                onEditValueChange={onEditValueChange}
                onSaveEdit={onSaveEdit}
                onKeyDown={onKeyDown}
              />
            ) : (
              <td className="px-3 py-2 text-right">
                {typedMoney(row.employerContributions)}
              </td>
            )}
            {isEditable ? (
              <EditableCell
                label={`Distributions, ${row.year}`}
                value={row.distributions}
                formatter={typedMoney}
                isEditing={isEditingAnnual("distributions")}
                editValue={editValue}
                onStartEdit={() =>
                  onStartEdit(
                    "annual",
                    row.id,
                    "distributions",
                    row.distributions,
                  )
                }
                onEditValueChange={onEditValueChange}
                onSaveEdit={onSaveEdit}
                onKeyDown={onKeyDown}
              />
            ) : (
              <td className="px-3 py-2 text-right">
                {typedMoney(row.distributions)}
              </td>
            )}
            {isEditable ? (
              <EditableCell
                label={`Rollovers, ${row.year}`}
                value={row.rollovers}
                formatter={typedMoney}
                isEditing={isEditingAnnual("rollovers")}
                editValue={editValue}
                onStartEdit={() =>
                  onStartEdit("annual", row.id, "rollovers", row.rollovers)
                }
                onEditValueChange={onEditValueChange}
                onSaveEdit={onSaveEdit}
                onKeyDown={onKeyDown}
              />
            ) : (
              <td className="px-3 py-2 text-right">
                {typedMoney(row.rollovers)}
              </td>
            )}
            {isEditable ? (
              <EditableCell
                label={`Fees, ${row.year}`}
                value={row.fees}
                formatter={typedMoney}
                isEditing={isEditingAnnual("fees")}
                editValue={editValue}
                onStartEdit={() =>
                  onStartEdit("annual", row.id, "fees", row.fees)
                }
                onEditValueChange={onEditValueChange}
                onSaveEdit={onSaveEdit}
                onKeyDown={onKeyDown}
              />
            ) : (
              <td className="px-3 py-2 text-right">{typedMoney(row.fees)}</td>
            )}
            {isEditable ? (
              <EditableCell
                label={`Gain/Loss, ${row.year}`}
                value={row.yearlyGainLoss}
                formatter={typedMoney}
                isEditing={isEditingAnnual("yearlyGainLoss")}
                editValue={editValue}
                onStartEdit={() =>
                  onStartEdit(
                    "annual",
                    row.id,
                    "yearlyGainLoss",
                    row.yearlyGainLoss,
                  )
                }
                onEditValueChange={onEditValueChange}
                onSaveEdit={onSaveEdit}
                onKeyDown={onKeyDown}
                className={`font-medium ${gainColor}`}
                annotation={yearCashBasisAnnotation}
              />
            ) : (
              <td
                className={`px-3 py-2 text-right font-medium whitespace-nowrap ${gainColor}`}
              >
                {typedMoney(row.yearlyGainLoss)}
                {yearCashBasisAnnotation}
              </td>
            )}
            {isEditable ? (
              <EditableCell
                label={`Ending, ${row.year}`}
                value={row.endingBalance}
                formatter={formatCurrency}
                isEditing={isEditingAnnual("endingBalance")}
                editValue={editValue}
                onStartEdit={() =>
                  onStartEdit(
                    "annual",
                    row.id,
                    "endingBalance",
                    row.endingBalance,
                  )
                }
                onEditValueChange={onEditValueChange}
                onSaveEdit={onSaveEdit}
                onKeyDown={onKeyDown}
                className="font-medium"
              />
            ) : (
              <td className="px-3 py-2 text-right font-medium">
                {formatCurrency(row.endingBalance)}
              </td>
            )}
          </>
        )}
        {showBasis && (
          <>
            <td className="text-muted px-3 py-2 text-right">
              {currencyOrDash(yearCostBasis)}
            </td>
            <BasisTotalCell
              accounts={rothBasisAccountsForYear}
              field="contributionBasis"
            />
            <BasisTotalCell
              accounts={rothBasisAccountsForYear}
              field="conversionBasis"
            />
          </>
        )}
        {showUnrealized && (
          <td
            className={`px-3 py-2 text-right font-medium ${
              yearUnrealized === null
                ? ""
                : gainLossTextColor(yearUnrealized, "good")
            }`}
          >
            {currencyOrDash(yearUnrealized)}
          </td>
        )}
        <td
          className={`px-3 py-2 text-right font-medium ${row.annualReturnPct !== null ? gainLossTextColor(row.annualReturnPct, "good") : ""}`}
        >
          {!onlyBasis && <ReturnFigure row={row} />}
        </td>
      </tr>
      {isExpanded &&
        accounts.map((a, index) => {
          const accountEditable = row.isCurrentYear && canEdit;
          const figuresEditable = canEdit; // any year: a past year's change is previewed first
          const accountGainColor = gainColorOf(a.yearlyGainLoss);
          const isHistoricalDivider =
            activeAccountCount !== undefined &&
            index === activeAccountCount &&
            index > 0;
          const isDiscountBasis = isDiscountBasisEmployerContribution(
            a.accountType ?? "",
            a.subType,
          );
          const cashBasisGainLoss = combineCashBasisGainLoss(
            a.yearlyGainLoss,
            a.employerContributions,
          );
          const accountName = accountDisplayName({
            ...a,
            accountType: a.accountType ?? undefined,
          });
          const accountLabel = `${accountName} ${row.year}`;
          const showsCashBasis = isDiscountBasis && !row.nothingTyped;
          const cashBasisAnnotation = showsCashBasis ? (
            <HelpTip
              text={`${formatCurrency(cashBasisGainLoss)} ${CASH_BASIS_HELP}`}
            />
          ) : undefined;
          const costTracked = tracksCostBasis(a.accountType ?? "");
          const master = masterOf(a);
          const gain = gainOver([a]);
          const basis = gain?.costBasis ?? null;
          const unrealized = gain?.unrealized ?? null;
          // Roth basis is per person: shown per person with a basis row (BasisCell).
          const rothTracked = hasRothBasis(a);

          return (
            <React.Fragment key={a.id}>
              {isHistoricalDivider && (
                <tr className="bg-surface-elevated">
                  <td
                    colSpan={
                      (onlyBasis ? 2 : 10) +
                      (showBasis ? 3 : 0) +
                      (showUnrealized ? 1 : 0)
                    }
                    className="text-caption text-faint px-8 py-1 font-medium tracking-wide uppercase"
                  >
                    <span className="max-md:sticky max-md:left-4 max-md:inline-block">
                      Historical Accounts
                    </span>
                  </td>
                </tr>
              )}
              <tr
                // The fixed cell must be solid below `md`, and so must its row: no tint, no opacity.
                className={`group border-subtle max-md:bg-surface-sunken border-b max-md:align-top ${isHistoricalDivider || (activeAccountCount !== undefined && index >= activeAccountCount) ? "bg-surface-sunken/80 opacity-70 max-md:opacity-100" : "bg-surface-sunken/50"}`}
              >
                <td
                  className={`text-muted max-md:bg-surface-sunken px-3 py-1.5 pl-10 max-md:z-10 max-md:pl-4 ${TABLE_FIXED_CELL}`}
                >
                  <span className="flex items-center gap-2 max-md:block max-md:space-x-2">
                    <span>{accountName}</span>
                    {!onlyBasis && (
                      <CheckBadge
                        checks={a.checks ?? []}
                        note={a.note ?? null}
                        estimatedFields={a.estimatedFields ?? []}
                        onOpen={onOpenNotes ? () => onOpenNotes(a) : undefined}
                      />
                    )}
                  </span>
                  {comparesGain && (
                    <FixedColumnNote>
                      <AccountDifference account={a} />
                    </FixedColumnNote>
                  )}
                </td>
                {!onlyBasis && (
                  <>
                    {figuresEditable ? (
                      <EditableCell
                        label={`Beginning, ${accountLabel}`}
                        value={a.beginningBalance}
                        formatter={formatCurrency}
                        isEditing={isEditingAccount(a.id, "beginningBalance")}
                        editValue={editValue}
                        onStartEdit={() =>
                          onStartEdit(
                            "account",
                            a.id,
                            "beginningBalance",
                            a.beginningBalance,
                          )
                        }
                        onEditValueChange={onEditValueChange}
                        onSaveEdit={onSaveEdit}
                        onKeyDown={onKeyDown}
                        className="text-muted"
                      />
                    ) : (
                      <td className="text-muted px-3 py-1.5 text-right">
                        {formatCurrency(a.beginningBalance)}
                      </td>
                    )}
                    {figuresEditable ? (
                      <EditableCell
                        label={`Total Contributions, ${accountLabel}`}
                        value={a.totalContributions}
                        formatter={typedMoney}
                        isEditing={isEditingAccount(a.id, "totalContributions")}
                        editValue={editValue}
                        onStartEdit={() =>
                          onStartEdit(
                            "account",
                            a.id,
                            "totalContributions",
                            a.totalContributions,
                          )
                        }
                        onEditValueChange={onEditValueChange}
                        onSaveEdit={onSaveEdit}
                        onKeyDown={onKeyDown}
                        className="text-muted"
                      />
                    ) : (
                      <td className="text-muted px-3 py-1.5 text-right">
                        {typedMoney(a.totalContributions)}
                      </td>
                    )}
                    {figuresEditable ? (
                      <EditableCell
                        label={`Employer Match, ${accountLabel}`}
                        value={a.employerContributions}
                        formatter={typedMoney}
                        isEditing={isEditingAccount(
                          a.id,
                          "employerContributions",
                        )}
                        editValue={editValue}
                        onStartEdit={() =>
                          onStartEdit(
                            "account",
                            a.id,
                            "employerContributions",
                            a.employerContributions,
                          )
                        }
                        onEditValueChange={onEditValueChange}
                        onSaveEdit={onSaveEdit}
                        onKeyDown={onKeyDown}
                        className="text-muted"
                      />
                    ) : (
                      <td className="text-muted px-3 py-1.5 text-right">
                        {typedMoney(a.employerContributions)}
                      </td>
                    )}
                    {figuresEditable ? (
                      <EditableCell
                        label={`Distributions, ${accountLabel}`}
                        value={a.distributions}
                        formatter={typedMoney}
                        isEditing={isEditingAccount(a.id, "distributions")}
                        editValue={editValue}
                        onStartEdit={() =>
                          onStartEdit(
                            "account",
                            a.id,
                            "distributions",
                            a.distributions,
                          )
                        }
                        onEditValueChange={onEditValueChange}
                        onSaveEdit={onSaveEdit}
                        onKeyDown={onKeyDown}
                        className="text-muted"
                      />
                    ) : (
                      <td className="text-muted px-3 py-1.5 text-right">
                        {typedMoney(a.distributions)}
                      </td>
                    )}
                    {figuresEditable ? (
                      <EditableCell
                        label={`Rollovers, ${accountLabel}`}
                        value={a.rollovers}
                        formatter={typedMoney}
                        isEditing={isEditingAccount(a.id, "rollovers")}
                        editValue={editValue}
                        onStartEdit={() =>
                          onStartEdit("account", a.id, "rollovers", a.rollovers)
                        }
                        onEditValueChange={onEditValueChange}
                        onSaveEdit={onSaveEdit}
                        onKeyDown={onKeyDown}
                        className="text-muted"
                      />
                    ) : (
                      <td className="text-muted px-3 py-1.5 text-right">
                        {typedMoney(a.rollovers)}
                      </td>
                    )}
                    {figuresEditable ? (
                      <EditableCell
                        label={`Fees, ${accountLabel}`}
                        value={a.fees}
                        formatter={typedMoney}
                        isEditing={isEditingAccount(a.id, "fees")}
                        editValue={editValue}
                        onStartEdit={() =>
                          onStartEdit("account", a.id, "fees", a.fees)
                        }
                        onEditValueChange={onEditValueChange}
                        onSaveEdit={onSaveEdit}
                        onKeyDown={onKeyDown}
                        className="text-muted"
                      />
                    ) : (
                      <td className="text-muted px-3 py-1.5 text-right">
                        {typedMoney(a.fees)}
                      </td>
                    )}
                    {figuresEditable ? (
                      <EditableCell
                        label={`Gain/Loss, ${accountLabel}`}
                        value={a.yearlyGainLoss}
                        formatter={typedMoney}
                        isEditing={isEditingAccount(a.id, "yearlyGainLoss")}
                        editValue={editValue}
                        onStartEdit={() =>
                          onStartEdit(
                            "account",
                            a.id,
                            "yearlyGainLoss",
                            a.yearlyGainLoss,
                          )
                        }
                        onEditValueChange={onEditValueChange}
                        onSaveEdit={onSaveEdit}
                        onKeyDown={onKeyDown}
                        className={accountGainColor}
                        annotation={cashBasisAnnotation}
                      />
                    ) : (
                      <td
                        className={`px-3 py-1.5 text-right whitespace-nowrap ${accountGainColor}`}
                      >
                        {typedMoney(a.yearlyGainLoss)}
                        {cashBasisAnnotation}
                      </td>
                    )}
                    {figuresEditable ? (
                      <EditableCell
                        label={`Ending, ${accountLabel}`}
                        value={a.endingBalance}
                        formatter={formatCurrency}
                        isEditing={isEditingAccount(a.id, "endingBalance")}
                        editValue={editValue}
                        onStartEdit={() =>
                          onStartEdit(
                            "account",
                            a.id,
                            "endingBalance",
                            a.endingBalance,
                          )
                        }
                        onEditValueChange={onEditValueChange}
                        onSaveEdit={onSaveEdit}
                        onKeyDown={onKeyDown}
                        className="text-muted"
                      />
                    ) : (
                      <td className="text-muted px-3 py-1.5 text-right">
                        {formatCurrency(a.endingBalance)}
                      </td>
                    )}
                  </>
                )}
                {showBasis && (
                  <>
                    {!costTracked ? (
                      <td className="text-faint px-3 py-1.5 text-right">—</td>
                    ) : accountEditable && master ? (
                      <EditableCell
                        label={`Cost Basis, ${accountLabel}`}
                        value={Number(master.costBasis)}
                        formatter={() => currencyOrDash(basis)}
                        isEditing={
                          editingCell?.type === "master" &&
                          editingCell.id === master.id &&
                          editingCell.field === "costBasis"
                        }
                        editValue={editValue}
                        onStartEdit={() =>
                          onStartEdit("master", master.id, "costBasis", basis)
                        }
                        onEditValueChange={onEditValueChange}
                        onSaveEdit={onSaveEdit}
                        onKeyDown={onKeyDown}
                        className="text-muted"
                      />
                    ) : (
                      <td className="text-muted px-3 py-1.5 text-right">
                        {currencyOrDash(basis)}
                      </td>
                    )}
                    {!rothTracked ? (
                      <td className="text-faint px-3 py-1.5 text-right">—</td>
                    ) : (
                      <BasisCell
                        row={a}
                        field="contributionBasis"
                        editable={!!accountEditable}
                        editingField={
                          editingCell?.type === "basis" &&
                          editingCell.id === a.id
                            ? editingCell.field
                            : null
                        }
                        editValue={editValue}
                        onStartEdit={(editField, current) =>
                          onStartEdit("basis", a.id, editField, current)
                        }
                        onEditValueChange={onEditValueChange}
                        onSaveEdit={onSaveEdit}
                        onKeyDown={onKeyDown}
                      />
                    )}
                    {!rothTracked ? (
                      <td className="text-faint px-3 py-1.5 text-right">—</td>
                    ) : (
                      <BasisCell
                        row={a}
                        field="conversionBasis"
                        editable={!!accountEditable}
                        editingField={
                          editingCell?.type === "basis" &&
                          editingCell.id === a.id
                            ? editingCell.field
                            : null
                        }
                        editValue={editValue}
                        onStartEdit={(editField, current) =>
                          onStartEdit("basis", a.id, editField, current)
                        }
                        onEditValueChange={onEditValueChange}
                        onSaveEdit={onSaveEdit}
                        onKeyDown={onKeyDown}
                      />
                    )}
                  </>
                )}
                {showUnrealized &&
                  (!costTracked || unrealized === null ? (
                    <td className="text-faint px-3 py-1.5 text-right">—</td>
                  ) : (
                    <td
                      className={`px-3 py-1.5 text-right font-medium ${gainLossTextColor(unrealized, "good")}`}
                    >
                      {formatCurrency(unrealized)}
                    </td>
                  ))}
                <td
                  className={`px-3 py-1.5 text-right font-medium ${a.annualReturnPct !== null ? gainLossTextColor(a.annualReturnPct, "good") : "text-muted"}`}
                >
                  {!onlyBasis && <ReturnFigure row={a} linked={false} />}
                </td>
              </tr>
            </React.Fragment>
          );
        })}
    </>
  );
}
