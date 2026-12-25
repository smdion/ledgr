"use client";

/** Settings card for the SimpleFIN Bridge connection (Phase 1: daily linked-balance pulse only — no budget/category sync, so this doesn't reuse ServiceCard's YNAB/Actual-specific fields). */
import React, { useState } from "react";
import { InstitutionHeading } from "./simplefin-stale-feeds";
import { trpc } from "@/lib/trpc";
import { errorText } from "@/lib/utils/mutation-error";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { confirm } from "@/components/ui/confirm-dialog";
import { SIMPLEFIN_REMOVE_CONFIRM } from "@/lib/config/display-labels/integrations";
import { formatCurrency } from "@/lib/utils/format";
import {
  ConnectionResultMessage,
  LastSyncedStatus,
  SecretConnectForm,
  UnreadableNote,
} from "./integrations/connection-card";
import {
  AccountRow,
  type SimplefinAccountListItem,
} from "./simplefin-account-row";

/** Group accounts by institution, preserving the orgName/accountName order the query already returns. */
function groupAccountsByOrg(
  accounts: SimplefinAccountListItem[],
): Array<[string, SimplefinAccountListItem[]]> {
  const groups = new Map<string, SimplefinAccountListItem[]>();
  for (const account of accounts) {
    const existing = groups.get(account.orgName);
    if (existing) existing.push(account);
    else groups.set(account.orgName, [account]);
  }
  return Array.from(groups.entries());
}

export function SimplefinCard() {
  const utils = trpc.useUtils();
  const [setupToken, setSetupToken] = useState("");
  const [showUpdateToken, setShowUpdateToken] = useState(false);

  const { data: status } = trpc.simplefin.getStatus.useQuery();
  const isConnected = status?.credentials === "ok";
  const { data: accounts } = trpc.simplefin.listAccounts.useQuery(undefined, {
    enabled: isConnected,
  });
  const { data: matchableAccounts } =
    trpc.simplefin.listMatchableAccounts.useQuery(undefined, {
      enabled: isConnected,
    });

  const invalidate = () => {
    utils.simplefin.getStatus.invalidate();
    utils.simplefin.listBalanceHistory.invalidate();
    utils.simplefin.listAccounts.invalidate();
  };

  const setAccountIncludedMut = trpc.simplefin.setAccountIncluded.useMutation({
    onSuccess: invalidate,
  });
  const { data: linkableLoans } = trpc.simplefin.listLinkableLoans.useQuery();
  const setLoanLinkMut = trpc.simplefin.setLoanLink.useMutation({
    onSuccess: () => {
      utils.simplefin.invalidate();
      utils.mortgage.invalidate();
      utils.assets.invalidate();
    },
  });
  const setAccountMappingMut = trpc.simplefin.setAccountMapping.useMutation({
    onSuccess: invalidate,
  });
  const acceptSuggestionsMut = trpc.simplefin.acceptLinkSuggestions.useMutation(
    { onSuccess: invalidate },
  );
  const suggestionCount = (accounts ?? []).filter((a) => a.suggestion).length;

  const saveTokenMut = trpc.simplefin.saveToken.useMutation({
    onSuccess: () => {
      invalidate();
      setSetupToken("");
      setShowUpdateToken(false);
    },
  });
  const testConnectionMut = trpc.simplefin.testConnection.useMutation();
  const syncNowMut = trpc.simplefin.syncNow.useMutation({
    onSuccess: invalidate,
  });
  const removeConnectionMut = trpc.simplefin.removeConnection.useMutation({
    onSuccess: invalidate,
  });

  const handleConnect = () => {
    if (!setupToken) return;
    saveTokenMut.mutate({ setupToken });
  };
  const handleRemove = async () => {
    const { message, action } = SIMPLEFIN_REMOVE_CONFIRM;
    if (await confirm(message, action)) removeConnectionMut.mutate();
  };

  return (
    <Card title="SimpleFIN Bridge">
      <div className="space-y-4">
        <p className="text-muted text-xs">
          Links to{" "}
          <a
            href="https://beta-bridge.simplefin.org/"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-primary underline"
          >
            SimpleFIN Bridge
          </a>{" "}
          for a daily linked-account balance total on the dashboard. Read-only —
          never writes to your banks. Doesn&apos;t replace the weekly portfolio
          snapshot (sub-account tax classification still needs to be entered
          manually).
        </p>

        <UnreadableNote service="simplefin" status={status} />
        {isConnected && <LastSyncedStatus lastSyncedAt={status.lastSyncedAt} />}

        {(!isConnected || showUpdateToken) && (
          <SecretConnectForm
            inputId="simplefin-setup-token"
            label="Setup Token"
            placeholder="One-time setup token from SimpleFIN Bridge"
            value={setupToken}
            onChange={setSetupToken}
            onConnect={handleConnect}
            pending={saveTokenMut.isPending}
            showCancel={showUpdateToken}
            onCancel={() => setShowUpdateToken(false)}
            errorMessage={
              saveTokenMut.isError ? errorText(saveTokenMut.error) : null
            }
          />
        )}

        {isConnected && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => testConnectionMut.mutate()}
              disabled={testConnectionMut.isPending}
            >
              {testConnectionMut.isPending ? "Testing..." : "Test"}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => syncNowMut.mutate()}
              disabled={syncNowMut.isPending}
              title="Pull current balances and update today's snapshot"
            >
              {syncNowMut.isPending ? "Syncing..." : "Sync Now"}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowUpdateToken(!showUpdateToken)}
            >
              {showUpdateToken ? "Hide" : "Reconnect"}
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={handleRemove}
              disabled={removeConnectionMut.isPending}
            >
              Remove
            </Button>
          </div>
        )}

        {testConnectionMut.isSuccess && (
          <ConnectionResultMessage
            tone={testConnectionMut.data.ok ? "success" : "error"}
          >
            {testConnectionMut.data.ok
              ? `Connected: ${testConnectionMut.data.accountCount} linked account(s)`
              : testConnectionMut.data.error}
          </ConnectionResultMessage>
        )}

        {syncNowMut.isSuccess && (
          <ConnectionResultMessage tone="success">
            Synced {syncNowMut.data.accountCount} account(s), total{" "}
            {formatCurrency(syncNowMut.data.totalBalance)}
          </ConnectionResultMessage>
        )}
        {syncNowMut.isError && (
          <ConnectionResultMessage tone="error">
            {errorText(syncNowMut.error)}
          </ConnectionResultMessage>
        )}

        {isConnected && accounts && accounts.length > 0 && (
          <div className="border-subtle space-y-3 border-t pt-3">
            <p className="text-caption text-faint">
              Unchecking an account removes it from today&apos;s total
              immediately — it doesn&apos;t change any prior day&apos;s history.
              Matching an account to an existing tracked account shows how its
              live balance compares to your last snapshot — it never writes to
              the snapshot. You can match more than one SimpleFIN account to the
              same tracked account (e.g. a historical split) — the comparison
              uses their combined balance.
            </p>
            {suggestionCount > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded bg-blue-50 p-2 text-xs text-blue-900 dark:bg-blue-950/30 dark:text-blue-200">
                <span>
                  {suggestionCount} account{suggestionCount === 1 ? "" : "s"}{" "}
                  can be linked (or linked more precisely) by institution,
                  account type and balance — check each suggestion below, or
                </span>
                <Button
                  size="xs"
                  variant="primary"
                  disabled={acceptSuggestionsMut.isPending}
                  onClick={() => acceptSuggestionsMut.mutate({})}
                >
                  Link all suggestions
                </Button>
              </div>
            )}
            {groupAccountsByOrg(accounts).map(([orgName, orgAccounts]) => (
              <div key={orgName}>
                <InstitutionHeading orgName={orgName} />
                <div className="space-y-2">
                  {orgAccounts.map((account) => (
                    <AccountRow
                      key={account.id}
                      account={account}
                      matchableAccounts={matchableAccounts ?? []}
                      linkableLoans={linkableLoans ?? []}
                      onLinkLoan={(loanId) =>
                        setLoanLinkMut.mutate({ id: account.id, loanId })
                      }
                      onToggleIncluded={(isIncluded) =>
                        setAccountIncludedMut.mutate({
                          id: account.id,
                          isIncluded,
                        })
                      }
                      onMatch={(performanceAccountId, subKey) =>
                        setAccountMappingMut.mutate({
                          id: account.id,
                          performanceAccountId,
                          subKey,
                        })
                      }
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}
