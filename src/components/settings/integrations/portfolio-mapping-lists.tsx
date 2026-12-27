/** The portfolio mapping section's lists: mapped labels, rollups, the
 *  unmapped tracking accounts and the new mapping's options. */
import { formatCurrency } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import {
  allowedDirectionsForLocalId,
  mappingsWithTypedIds,
} from "@/lib/pure/sync/account-mapping";
import {
  mappedAccounts,
  mappedName,
  mappingLocalId,
  type LocalAccount,
} from "@/lib/utils/mapped-accounts";
import type { PreviewData, Service } from "../integrations-types";
import type { IntegrationPortfolioMutations } from "./use-integration-portfolio-mutations";

type Portfolio = NonNullable<PreviewData["portfolio"]>;

type LocalOption = LocalAccount & {
  /** Tells apart two owners' parts of one account, which share a `localId`. */
  ownerPersonId?: number | null;
  fedBySimplefin?: boolean;
};

/** The Ledgr accounts a mapping can name, in the pickers' groups. */
function localOptionGroups(
  portfolio: Portfolio,
): { title: string; accounts: LocalOption[] }[] {
  return [
    {
      title: "Portfolio Accounts",
      accounts: portfolio.localAccounts.map((a) => ({
        ...a,
        localId: `performance:${a.performanceAccountId}`,
      })),
    },
    {
      title: "Assets / Liabilities",
      accounts: portfolio.assetAccounts.map((a) => ({
        ...a,
        localId: `asset:${a.id}`,
      })),
    },
    {
      title: "Mortgage Properties",
      accounts: portfolio.mortgageAccounts.map((m) => ({
        label: m.label,
        balance: m.value,
        fedBySimplefin: m.fedBySimplefin,
        localId: `mortgage:${m.id}:${m.type}`,
      })),
    },
    {
      title: "Debts",
      accounts: portfolio.debtAccounts.map((d) => ({
        label: d.label,
        balance: d.value,
        localId: `debt:${d.id}`,
      })),
    },
  ];
}

const localOptions = (portfolio: Portfolio) =>
  localOptionGroups(portfolio).flatMap((g) => g.accounts);

/** The groups without the accounts a mapping already stands for. A mapping that holds
 *  only a name is never synced, so its account stays on offer. */
function unmappedOptionGroups(portfolio: Portfolio) {
  const groups = localOptionGroups(portfolio);
  const all = groups.flatMap((g) => g.accounts);
  const mapped = new Set(
    portfolio.existingMappings
      .filter((m) => mappingLocalId(m) !== undefined)
      .flatMap((m) => mappedAccounts(m, all)),
  );
  return groups.map((g) => ({
    ...g,
    accounts: g.accounts.filter((a) => !mapped.has(a)),
  }));
}

/** A picker's value. The name is part of it: two owners' parts share a `localId`. */
const optionValue = (a: LocalOption) => `${a.localId}|${a.label}`;
const optionKey = (a: LocalOption) => `${a.localId}:${a.ownerPersonId ?? ""}`;

/** A mapping's Ledgr-side label: its account's name now, or the saved one. */
export function mappedLocalLabel(
  m: Portfolio["existingMappings"][number],
  portfolio: Portfolio,
) {
  return mappedName(m, localOptions(portfolio));
}

/** Which Ledgr accounts roll up into each tracking account. */
export function renderRollupSummary(portfolio: Portfolio) {
  const all = localOptions(portfolio);
  const rollups = new Map<string, Portfolio["existingMappings"]>();
  for (const m of portfolio.existingMappings)
    rollups.set(m.remoteAccountId, [
      ...(rollups.get(m.remoteAccountId) ?? []),
      m,
    ]);
  const multiRollups = Array.from(rollups.entries()).filter(
    ([, mappings]) => mappings.length > 1,
  );
  if (multiRollups.length === 0) return null;
  return (
    <div className="text-caption text-faint space-y-0.5">
      {multiRollups.map(([remoteId, mappings]) => {
        const tracking = portfolio.trackingAccounts.find(
          (a) => a.id === remoteId,
        );
        // Each account once: two mappings can stand for the same ones.
        const accounts = [
          ...new Set(mappings.flatMap((m) => mappedAccounts(m, all))),
        ];
        const localTotal = accounts.reduce((sum, a) => sum + a.balance, 0);
        return (
          <div key={remoteId}>
            {mappings.map((m) => mappedName(m, all)).join(" + ")} ={" "}
            {formatCurrency(localTotal)} &rarr; {tracking?.name ?? "Unknown"}
            {accounts.some((a) => a.fedBySimplefin) &&
              " (paused: SimpleFIN reports this loan)"}
          </div>
        );
      })}
    </div>
  );
}

/** The tracking accounts with no mapping, each with its map or create controls. */
export function renderUnmappedTracking(
  portfolio: NonNullable<PreviewData["portfolio"]>,
  mappedRemoteIds: Set<string>,
  createAssetAndMapMut: IntegrationPortfolioMutations["createAssetAndMap"],
  service: Service,
  updateMappingsMut: IntegrationPortfolioMutations["updateMappings"],
) {
  const unmappedTracking = portfolio.trackingAccounts.filter(
    (a) => !mappedRemoteIds.has(a.id),
  );
  if (unmappedTracking.length === 0) return null;

  // A loan SimpleFIN reports can't also be pulled from here.
  const availableLocal = unmappedOptionGroups(portfolio)
    .flatMap((g) => g.accounts)
    .filter((a) => !a.fedBySimplefin);

  return (
    <div className="border-subtle space-y-1 border-t pt-2">
      <p className="text-caption text-muted font-medium">
        Unmapped tracking accounts ({unmappedTracking.length})
      </p>
      <div className="space-y-1">
        {unmappedTracking.map((t) => (
          <div key={t.id} className="space-y-0.5">
            <div className="flex items-center gap-1.5 text-xs">
              <Badge
                color="purple"
                size="sm"
                case="normal"
                className="whitespace-nowrap"
              >
                API only
              </Badge>
              <span className="text-muted flex-1 truncate">{t.name}</span>
              <span className="text-faint text-caption whitespace-nowrap tabular-nums">
                {formatCurrency(t.balance)}
              </span>
              <button
                onClick={() =>
                  createAssetAndMapMut.mutate({
                    service,
                    assetName: t.name,
                    balance: t.balance,
                    remoteAccountId: t.id,
                    syncDirection: "pull",
                  })
                }
                disabled={createAssetAndMapMut.isPending}
                className="text-caption rounded bg-blue-50 px-1.5 py-0.5 whitespace-nowrap text-blue-600 hover:bg-blue-100 disabled:opacity-50"
              >
                + Create Asset
              </button>
            </div>
            {availableLocal.length > 0 && (
              <div className="flex items-center gap-1 pl-14">
                <select
                  aria-label="Link to existing account"
                  defaultValue=""
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const opt = availableLocal.find(
                      (o) => optionValue(o) === e.target.value,
                    );
                    if (!opt) return;
                    const updated = [
                      ...portfolio.existingMappings,
                      {
                        localId: opt.localId,
                        localName: opt.label,
                        remoteAccountId: t.id,
                        syncDirection: allowedDirectionsForLocalId(
                          opt.localId,
                        ).includes("pull")
                          ? ("pull" as const)
                          : ("push" as const),
                      },
                    ];
                    updateMappingsMut.mutate({
                      service,
                      mappings: mappingsWithTypedIds(updated),
                    });
                  }}
                  className="text-caption bg-surface-primary flex-1 rounded border px-1 py-0.5"
                >
                  <option value="">Link to existing...</option>
                  {availableLocal.map((l) => (
                    <option key={optionKey(l)} value={optionValue(l)}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** The new mapping's Ledgr account options, without those already mapped. */
export function renderLocalAccountOptions(portfolio: Portfolio) {
  return (
    <>
      {unmappedOptionGroups(portfolio)
        .filter((g) => g.accounts.length > 0)
        .map((g) => (
          <optgroup key={g.title} label={g.title}>
            {g.accounts.map((a) => (
              <option key={optionKey(a)} value={optionValue(a)}>
                {a.label} ({formatCurrency(a.balance)})
              </option>
            ))}
          </optgroup>
        ))}
      {/* Fixed pseudo-accounts many on-budget accounts can share (summed by
       * getEffectiveCash/getEffectiveCreditCardDebt); never hidden once
       * mapped, since several mappings to one bucket are normal. */}
      <optgroup label="Cash / Credit Card">
        <option value="cash|Cash">Cash (combine accounts)</option>
        <option value="creditCard|Credit Card">
          Credit Card (combine accounts)
        </option>
      </optgroup>
    </>
  );
}

/** The new mapping's budget account options for the picked Ledgr account. */
export function renderRemoteAccountOptions(
  newPortfolioIsCashOrCredit: boolean,
  portfolio: NonNullable<PreviewData["portfolio"]>,
  newPortfolioLocal: string,
) {
  if (!newPortfolioIsCashOrCredit) {
    return portfolio.trackingAccounts.map((a) => (
      <option key={a.id} value={a.id}>
        {a.name} ({formatCurrency(a.balance)})
      </option>
    ));
  }
  // Cash/Credit Card map to on-budget accounts (not in trackingAccounts), so
  // offer the full list minus accounts already in this bucket.
  const bucketLocalId = newPortfolioLocal.split("|")[0];
  const alreadyInBucket = new Set(
    portfolio.existingMappings
      .filter((m) => m.localId === bucketLocalId)
      .map((m) => m.remoteAccountId),
  );
  return portfolio.allAccounts
    .filter((a) => !alreadyInBucket.has(a.id))
    .map((a) => (
      <option key={a.id} value={a.id}>
        {a.name} ({formatCurrency(a.balance)})
      </option>
    ));
}
