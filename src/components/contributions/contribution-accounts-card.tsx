"use client";

/** Expandable account card that composes settings, sub-accounts, and contributions sections for a single performance account. */

import React, { useState } from "react";
import {
  formatCurrency,
  accountDisplayName,
  ownerDisplayName,
} from "@/lib/utils/format";
import { confirm } from "@/components/ui/confirm-dialog";
import {
  accountBorderColor,
  accountMatchColor,
  accountColor,
} from "@/lib/utils/colors";
import { getAccountTypeConfig } from "@/lib/config/account-types";
import type { AccountCategory } from "@/lib/config/account-types";
import {
  CONTRIBUTION_SCALING_LABELS,
  contributionScalingFor,
  contributionScalingsFor,
} from "@/lib/config/contribution-scaling";
import type { ContribRow, PortfolioSub } from "./contribution-accounts-types";
import { partOwnerIds } from "@/lib/utils/part-owners";
import { InlineText, InlineSelect } from "./contribution-accounts-inline";
import { AccountOwnerSelect } from "./contribution-account-owner-select";
import { asButton } from "@/components/ui/as-button";
import { Button } from "@/components/ui/button";
import { TextAction } from "@/components/ui/text-action";
import {
  SubAccountRow,
  SubAccountInactiveSection,
  AddSubAccountForm,
} from "./contribution-accounts-sub-account";
import {
  ContributionRow,
  AddContributionForm,
} from "./contribution-accounts-contrib-row";
import {
  AccountLiveSection,
  AccountLiveSummary,
  type AccountInsight,
} from "../portfolio/account-live-data";
import type { Holding } from "@/components/investments/fund-holding-row";

export function AccountCard({
  account: pa,
  contributions,
  balance,
  insight,
  holdings = [],
  showLive = false,
  portfolioSubs,
  people,
  jobs,
  personOptions,
  categoryOptions,
  accountTypeOptions,
  activeProfileName,
  activeProfileFields,
  isExpanded,
  onToggleExpand,
  onPerfUpdate,
  onContributionUpdate,
  onDelete,
  activeAccounts: _activeAccounts,
  onLinkContribution: _onLinkContribution,
  onCreateContribution,
  onSubAccountUpdate,
  onCreateSubAccount,
}: {
  account: {
    id: number;
    institution: string;
    accountType: string;
    subType: string | null;
    label: string | null;
    accountLabel: string;
    displayName: string | null;
    ownerPersonId: number | null;
    ownershipType: string;
    partsOwner: string | null;
    retirementBehavior?: string;
    contributionScaling?: string;
    parentCategory: string;
    isActive: boolean;
    displayOrder: number;
  };
  contributions: ContribRow[];
  balance: number | null;
  /** SimpleFIN detail for this account (absent when not linked). */
  insight?: AccountInsight;
  holdings?: Holding[];
  /** False until the SimpleFIN detail loads: the section is left out. */
  showLive?: boolean;
  portfolioSubs: PortfolioSub[];
  people: { id: number; name: string }[];
  jobs: { id: number; employerName: string }[];
  personOptions: { value: string; label: string }[];
  categoryOptions: { value: string; label: string }[];
  accountTypeOptions: { value: string; label: string }[];
  /** Name of the globally-active Contribution Profile, or null if none —
   *  shown per contribution row so "why is this here" is answerable
   *  without leaving the Portfolio page. */
  activeProfileName: string | null;
  /** That profile's raw active-fields map, keyed by contribution account id
   *  — a key absent from this map means the account has no entry in the
   *  active profile at all, not that it's `null`. */
  activeProfileFields: Record<string, Record<string, unknown>>;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onPerfUpdate?: (updates: Record<string, unknown>) => void;
  onContributionUpdate?: (
    c: ContribRow,
    updates: Record<string, unknown>,
  ) => void;
  onDelete?: () => void;
  activeAccounts: { id: number; institution: string; accountLabel: string }[];
  onLinkContribution?: (
    contribId: number,
    perfAccountId: number | null,
  ) => void;
  onCreateContribution?: (data: Record<string, unknown>) => void;
  onSubAccountUpdate?: (
    id: number,
    updates: {
      ownerPersonId?: number | null;
      isActive?: boolean;
      label?: string | null;
      taxType?: string;
    },
  ) => void;
  onCreateSubAccount?: (data: {
    institution: string;
    taxType: string;
    amount: string;
    accountType: string;
    subType?: string | null;
    label?: string | null;
    parentCategory: string;
    ownerPersonId?: number | null;
  }) => void;
}) {
  const [showAddContribution, setShowAddContribution] = useState(false);
  const [showAddSubAccount, setShowAddSubAccount] = useState(false);
  const [showInactiveContributions, setShowInactiveContributions] =
    useState(false);
  const [showDanger, setShowDanger] = useState(false);
  const [openSection, setOpenSection] = useState<
    "live" | "subs" | "contribs" | "settings" | null
  >(insight && insight.status !== "none" ? "live" : "settings");

  // Account type from the master record (no resolution needed)
  const accountType = pa.accountType as AccountCategory | null;
  const cfg = accountType ? getAccountTypeConfig(accountType) : null;
  const borderColor = accountType ? accountBorderColor(accountType) : "";
  const bgLight = accountType ? accountMatchColor(accountType) : "";

  const activeContributions = contributions.filter((c) => c.isActive);
  const inactiveContributions = contributions.filter((c) => !c.isActive);
  // At most one active contribution per account holds match config; its match
  // applies to all active splits combined before capping, so a sibling without
  // config still earns a proportional share (ContributionRow says so).
  const matchConfigContribution = activeContributions.find(
    (c) => c.employerMatchType && c.employerMatchType !== "none", // stored text: "" = no match
  );
  const activeSubs = portfolioSubs.filter((s) => s.isActive);
  const inactiveSubs = portfolioSubs.filter((s) => !s.isActive);
  const partsDiffer = partOwnerIds(activeSubs, pa).length > 1;

  const toggleSection = (s: "live" | "subs" | "contribs" | "settings") =>
    setOpenSection(openSection === s ? null : s);

  return (
    <div
      className={`overflow-hidden rounded-lg border ${!pa.isActive ? "opacity-50" : ""} ${borderColor}`}
    >
      {/* Header row — always visible fields */}{" "}
      <div
        // On a phone the details take a second line, so the name has the first.
        className={`hover:bg-surface-sunken flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 focus-visible:-outline-offset-2 sm:flex-nowrap ${isExpanded ? bgLight : "bg-surface-primary"}`}
        {...asButton(onToggleExpand, isExpanded)}
      >
        {/* Color indicator */}
        <div
          className={`h-8 w-1.5 rounded-full ${accountType ? accountColor(accountType) : "bg-surface-strong"} flex-shrink-0`}
        />
        {/* Name */}
        <div className="min-w-0 flex-1">
          <div className="text-primary truncate text-sm font-medium">
            {accountDisplayName(pa)}
          </div>
          <div className="text-caption text-faint truncate">
            {pa.institution}
            {insight && (
              <>
                {" · "}
                <AccountLiveSummary insight={insight} />
              </>
            )}
          </div>
        </div>
        <span aria-hidden="true" className="order-2 w-full sm:hidden" />
        {/* Account Type */}
        <div className="text-muted order-2 text-xs sm:order-none sm:w-20 sm:text-center">
          {cfg?.displayLabel ?? "—"}
        </div>
        {/* Balance */}
        <div className="text-muted order-2 text-xs tabular-nums sm:order-none sm:w-24 sm:text-right">
          {balance !== null ? formatCurrency(balance) : "—"}
        </div>
        {/* Owner */}
        <div className="text-muted order-2 text-xs sm:order-none sm:w-20 sm:text-center">
          {pa.partsOwner ?? ownerDisplayName(pa.ownerPersonId, people)}
        </div>
        {/* Category */}
        <div className="text-muted order-2 text-xs sm:order-none sm:w-20 sm:text-center">
          {pa.parentCategory}
        </div>
        {/* Contrib count */}
        <div className="text-caption text-faint order-2 sm:order-none sm:w-16 sm:text-center">
          {activeContributions.length > 0
            ? `${activeContributions.length} contrib${activeContributions.length > 1 ? "s" : ""}`
            : ""}{" "}
        </div>{" "}
        {/* Expand indicator */}{" "}
        <span
          className={`text-faint order-1 text-xs transition-transform sm:order-none ${isExpanded ? "rotate-90" : ""}`}
        >
          {" "}
          &#9654;{" "}
        </span>{" "}
      </div>{" "}
      {/* Expanded detail — collapsible sections */}{" "}
      {isExpanded && (
        <div className="border-subtle bg-surface-sunken/50 border-t">
          {" "}
          {/* ── SimpleFIN: live balance, holdings, deposit check ── */}
          {showLive && (
            <div className="border-subtle border-b">
              <button
                onClick={() => toggleSection("live")}
                className="text-caption text-muted hover:bg-surface-elevated/50 flex w-full items-center justify-between px-4 py-2 font-semibold tracking-wider uppercase"
              >
                <span>Holdings &amp; Deposits</span>
                <span
                  className={`transition-transform ${openSection === "live" ? "rotate-90" : ""}`}
                >
                  &#9654;
                </span>
              </button>
              {openSection === "live" && (
                <div className="px-4 pb-3">
                  <AccountLiveSection insight={insight} holdings={holdings} />
                </div>
              )}
            </div>
          )}
          {/* ── Account Settings section ── */}{" "}
          {onPerfUpdate && (
            <div className="border-subtle border-b">
              {" "}
              <button
                onClick={() => toggleSection("settings")}
                className="text-caption text-muted hover:bg-surface-elevated/50 flex w-full items-center justify-between px-4 py-2 font-semibold tracking-wider uppercase"
              >
                {" "}
                <span>Account Settings</span>{" "}
                <span
                  className={`transition-transform ${openSection === "settings" ? "rotate-90" : ""}`}
                >
                  &#9654;
                </span>
              </button>
              {openSection === "settings" && (
                <div className="space-y-4 px-4 pb-3">
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                    <div>
                      <label className="text-caption text-muted mb-0.5 block">
                        Name (computed)
                      </label>
                      <div className="border-subtle bg-surface-sunken text-muted rounded border px-2 py-1 text-xs">
                        {accountDisplayName({ ...pa, displayName: null })}
                      </div>
                    </div>
                    <InlineText
                      label="Institution"
                      value={pa.institution}
                      onSave={(val) => {
                        if (val) onPerfUpdate({ institution: val });
                      }}
                    />
                    <InlineSelect
                      label="Account Type"
                      value={pa.accountType}
                      options={accountTypeOptions}
                      onChange={(val) => onPerfUpdate({ accountType: val })}
                    />
                    <InlineText
                      label="Label"
                      value={pa.label ?? ""}
                      placeholder="e.g. Long Term, Retirement"
                      onSave={(val) => onPerfUpdate({ label: val || null })}
                    />
                    <AccountOwnerSelect
                      ownerPersonId={pa.ownerPersonId}
                      partsDiffer={partsDiffer}
                      personOptions={personOptions}
                      onUpdate={onPerfUpdate}
                    />
                    {cfg?.parentCategory === null && (
                      <InlineSelect
                        label="Category"
                        value={pa.parentCategory}
                        options={categoryOptions}
                        onChange={(val) =>
                          onPerfUpdate({ parentCategory: val })
                        }
                      />
                    )}
                    <InlineSelect
                      label="After retirement"
                      value={
                        pa.retirementBehavior ?? "stops_at_owner_retirement"
                      }
                      options={[
                        {
                          value: "stops_at_owner_retirement",
                          label: "Stop contributions",
                        },
                        {
                          value: "stops_when_last_retires",
                          label: "Continue until last person retires",
                        },
                        {
                          value: "continues_after_retirement",
                          label: "Continue indefinitely",
                        },
                      ]}
                      onChange={(val) =>
                        onPerfUpdate({ retirementBehavior: val })
                      }
                    />
                    <InlineSelect
                      label="Contribution scaling"
                      value={contributionScalingFor(
                        pa.accountType,
                        pa.contributionScaling ?? "scales_with_salary",
                      )}
                      options={contributionScalingsFor(pa.accountType).map(
                        (value) => ({
                          value,
                          label: CONTRIBUTION_SCALING_LABELS[value],
                        }),
                      )}
                      onChange={(val) =>
                        onPerfUpdate({ contributionScaling: val })
                      }
                    />
                    <InlineText
                      label="Display Name"
                      value={pa.displayName ?? ""}
                      placeholder="Optional"
                      onSave={(val) =>
                        onPerfUpdate({ displayName: val || null })
                      }
                    />
                  </div>
                  {/* Danger zone — collapsed by default */}
                  <div className="mt-3 border-t pt-2">
                    <button
                      onClick={() => setShowDanger(!showDanger)}
                      className="text-caption font-semibold tracking-wider text-red-400 uppercase hover:text-red-500"
                    >
                      {showDanger ? "▾" : "▸"} Danger Zone
                    </button>
                    {showDanger && (
                      <div className="mt-2 flex items-center gap-3">
                        <Button
                          variant={pa.isActive ? "danger-ghost" : "secondary"}
                          size="sm"
                          className={pa.isActive ? "border border-red-300" : ""}
                          onClick={async () => {
                            if (
                              !pa.isActive ||
                              (await confirm(
                                "Close this account? Its balance will be recorded as $0 starting with your next portfolio snapshot — this snapshot's total won't change until then.",
                              ))
                            ) {
                              onPerfUpdate({ isActive: !pa.isActive });
                            }
                          }}
                        >
                          {pa.isActive ? "Close Account" : "Reopen Account"}
                        </Button>
                        {onDelete && (
                          <Button
                            variant="danger-ghost"
                            size="sm"
                            className="border border-red-300"
                            onClick={onDelete}
                          >
                            Delete Account
                          </Button>
                        )}
                      </div>
                    )}{" "}
                  </div>{" "}
                </div>
              )}{" "}
            </div>
          )}{" "}
          {/* ── Sub-Accounts section ── */}{" "}
          {portfolioSubs.length > 0 && (
            <div className="border-subtle border-b">
              {" "}
              <button
                onClick={() => toggleSection("subs")}
                className="text-caption text-muted hover:bg-surface-elevated/50 flex w-full items-center justify-between px-4 py-2 font-semibold tracking-wider uppercase"
              >
                {" "}
                <span>
                  {" "}
                  Sub-Accounts ({activeSubs.length}{" "}
                  {inactiveSubs.length > 0
                    ? ` + ${inactiveSubs.length} inactive`
                    : ""}
                  )
                </span>
                <span
                  className={`transition-transform ${openSection === "subs" ? "rotate-90" : ""}`}
                >
                  {" "}
                  &#9654;{" "}
                </span>{" "}
              </button>{" "}
              {openSection === "subs" && (
                <div className="space-y-2 px-4 pb-3">
                  {" "}
                  <p className="text-caption text-faint -mt-1 mb-1">
                    Balance entries tracked in your portfolio snapshots for this
                    account — distinct from the Contributions below, which is
                    about where new money is directed.
                  </p>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {" "}
                    {activeSubs.map((sub) => (
                      <SubAccountRow
                        key={sub.id}
                        sub={sub}
                        people={people}
                        onUpdate={onSubAccountUpdate}
                      />
                    ))}{" "}
                  </div>{" "}
                  {inactiveSubs.length > 0 && (
                    <SubAccountInactiveSection
                      subs={inactiveSubs}
                      people={people}
                      onUpdate={onSubAccountUpdate}
                    />
                  )}{" "}
                  {onCreateSubAccount && (
                    <div className="pt-1">
                      {" "}
                      {!showAddSubAccount ? (
                        <TextAction
                          tone="link"
                          onClick={() => setShowAddSubAccount(true)}
                        >
                          + Add Sub-Account
                        </TextAction>
                      ) : (
                        <AddSubAccountForm
                          institution={pa.institution}
                          accountType={pa.accountType}
                          parentCategory={pa.parentCategory}
                          ownerPersonId={pa.ownerPersonId}
                          people={people}
                          onSave={(data) => {
                            onCreateSubAccount(data);
                            setShowAddSubAccount(false);
                          }}
                          onCancel={() => setShowAddSubAccount(false)}
                        />
                      )}{" "}
                    </div>
                  )}{" "}
                </div>
              )}{" "}
            </div>
          )}{" "}
          {/* ── Contributions section ── */}{" "}
          <div>
            {" "}
            <button
              onClick={() => toggleSection("contribs")}
              className="text-caption text-muted hover:bg-surface-elevated/50 flex w-full items-center justify-between px-4 py-2 font-semibold tracking-wider uppercase"
            >
              {" "}
              <span> Contributions ({activeContributions.length})</span>
              <span
                className={`transition-transform ${openSection === "contribs" ? "rotate-90" : ""}`}
              >
                &#9654;
              </span>
            </button>
            {openSection === "contribs" && (
              <div className="px-4 pb-3">
                {activeContributions.length > 0 && (
                  <div className="space-y-2">
                    {activeContributions.map((c) => (
                      <ContributionRow
                        key={c.id}
                        contrib={c}
                        people={people}
                        jobs={jobs}
                        accountTypeOptions={accountTypeOptions}
                        activeProfileName={activeProfileName}
                        activeProfileFields={
                          activeProfileFields[String(c.id)] ?? null
                        }
                        sharedMatchFrom={
                          (!c.employerMatchType || // stored text: "" = no match
                            c.employerMatchType === "none") &&
                          matchConfigContribution &&
                          matchConfigContribution.id !== c.id
                            ? matchConfigContribution
                            : undefined
                        }
                        onUpdate={
                          onContributionUpdate
                            ? (updates) => onContributionUpdate(c, updates)
                            : undefined
                        }
                      />
                    ))}
                  </div>
                )}
                {inactiveContributions.length > 0 && (
                  <div className="mt-2">
                    <TextAction
                      tone="muted"
                      onClick={() =>
                        setShowInactiveContributions(!showInactiveContributions)
                      }
                    >
                      {showInactiveContributions ? "Hide" : "Show"}{" "}
                      {inactiveContributions.length} not funding a target
                    </TextAction>
                    {showInactiveContributions && (
                      <div className="mt-2 space-y-2">
                        {inactiveContributions.map((c) => (
                          <ContributionRow
                            key={c.id}
                            contrib={c}
                            people={people}
                            jobs={jobs}
                            accountTypeOptions={accountTypeOptions}
                            activeProfileName={activeProfileName}
                            activeProfileFields={
                              activeProfileFields[String(c.id)] ?? null
                            }
                            onUpdate={
                              onContributionUpdate
                                ? (updates) => onContributionUpdate(c, updates)
                                : undefined
                            }
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {activeContributions.length === 0 &&
                  inactiveContributions.length === 0 &&
                  !showAddContribution && (
                    <p className="text-faint py-1 text-xs">
                      No contributions linked yet.
                    </p>
                  )}
                {onCreateContribution && (
                  <div className="pt-2">
                    {!showAddContribution ? (
                      <TextAction
                        tone="link"
                        onClick={() => setShowAddContribution(true)}
                      >
                        + Add Contribution
                      </TextAction>
                    ) : (
                      <AddContributionForm
                        accountType={pa.accountType}
                        accountSubType={pa.subType}
                        parentCategory={pa.parentCategory}
                        performanceAccountId={pa.id}
                        ownerPersonId={pa.ownerPersonId}
                        people={people}
                        jobs={jobs}
                        onSave={(data) => {
                          onCreateContribution(data);
                          setShowAddContribution(false);
                        }}
                        onCancel={() => setShowAddContribution(false)}
                      />
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sub-Account Row + Inactive Section
// ---------------------------------------------------------------------------
