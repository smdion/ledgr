/** The portfolio mapping section's lists: mapped labels, rollups, the
 *  unmapped tracking accounts and the new mapping's options. */
import { formatCurrency } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  HOME_LOCAL_ID,
  isPushedMapping,
  linkDirection,
  mappingsWithTypedIds,
} from "@/lib/pure/sync/account-mapping";
import {
  linkedByRemote,
  mappedAccounts,
  mappedName,
  mappingLocalId,
  type LocalAccount,
} from "@/lib/utils/mapped-accounts";
import type { PreviewData, Service } from "../integrations-types";
import type { IntegrationPortfolioMutations } from "./use-integration-portfolio-mutations";

type Portfolio = NonNullable<PreviewData["portfolio"]>;

type LocalOption = LocalAccount & { fedBySimplefin?: boolean };

/** The Ledgr accounts a mapping can name, in the pickers' groups. */
function localOptionGroups(
  portfolio: Portfolio,
): { title: string; accounts: LocalOption[] }[] {
  return [
    {
      title: "Investment Accounts",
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
      title: "Home and Mortgages",
      accounts: [
        ...(portfolio.homeValue === null
          ? []
          : [
              {
                label: "Home Value",
                balance: portfolio.homeValue,
                localId: HOME_LOCAL_ID,
              },
            ]),
        ...portfolio.mortgageAccounts.map((m) => ({
          label: m.label,
          balance: m.value,
          fedBySimplefin: m.fedBySimplefin,
          localId: `mortgage:${m.id}:loanBalance`,
        })),
      ],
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

/** A picker's value and key: two owners' parts share a `localId`, and can share a name. */
const optionValue = (a: LocalOption) =>
  [a.localId, a.label, ...(a.ownerPersonId ? [a.ownerPersonId] : [])].join("|");

/** The Ledgr side of a new mapping to the picked option: a portfolio account's part
 *  with its owner, null when it has none. */
export function pickedAccount(value: string, portfolio: Portfolio) {
  const picked = localOptions(portfolio).find((a) => optionValue(a) === value);
  if (!picked) {
    const [localId = "", localName = ""] = value.split("|"); // Cash, Credit Card
    return { localId, localName };
  }
  const { localId, label: localName, ownerPersonId } = picked;
  return {
    localId,
    localName,
    ...(ownerPersonId !== undefined && { ownerPersonId }),
  };
}

/** A mapping's Ledgr-side label: its account's name now, or the saved one. */
export function mappedLocalLabel(
  m: Portfolio["existingMappings"][number],
  portfolio: Portfolio,
) {
  return mappedName(m, localOptions(portfolio));
}

/** What is sent to each tracking account that several Ledgr accounts are sent to. */
export function renderRollupSummary(portfolio: Portfolio) {
  const all = localOptions(portfolio);
  const multiRollups = [
    ...linkedByRemote(portfolio.existingMappings.filter(isPushedMapping), all),
  ].filter(([, { mappings }]) => mappings.length > 1);
  if (multiRollups.length === 0) return null;
  return (
    <div className="text-caption text-faint space-y-0.5">
      {multiRollups.map(([remoteId, { mappings, accounts }]) => {
        const tracking = portfolio.trackingAccounts.find(
          (a) => a.id === remoteId,
        );
        const localTotal = accounts.reduce((sum, a) => sum + a.balance, 0);
        return (
          <div key={remoteId}>
            {mappings.map((m) => mappedName(m, all)).join(" + ")} ={" "}
            {formatCurrency(localTotal)} &rarr; {tracking?.name ?? "Unknown"}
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
              <Button
                variant="secondary"
                size="xs"
                onClick={() =>
                  createAssetAndMapMut.mutate({
                    service,
                    assetName: t.name,
                    balance: t.balance,
                    remoteAccountId: t.id,
                  })
                }
                disabled={createAssetAndMapMut.isPending}
                className="whitespace-nowrap"
              >
                + Create Asset
              </Button>
            </div>
            {availableLocal.length > 0 && (
              <div className="flex items-center gap-1 pl-14">
                <select
                  aria-label="Link to existing account"
                  defaultValue=""
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const picked = pickedAccount(e.target.value, portfolio);
                    const updated = [
                      ...portfolio.existingMappings,
                      {
                        ...picked,
                        remoteAccountId: t.id,
                        syncDirection: linkDirection(picked),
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
                    <option key={optionValue(l)} value={optionValue(l)}>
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
              <option key={optionValue(a)} value={optionValue(a)}>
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
