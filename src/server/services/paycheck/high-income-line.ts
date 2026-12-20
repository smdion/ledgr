/**
 * The default high-income line for this household (lib/pure/paycheck/high-income-line.ts)
 * — from this year's filing status, the same resolver the paycheck and caps
 * use. The saved setting is applied by the client hook and highIncomeLineInEffect.
 */
import { SK_HIGH_INCOME_THRESHOLD } from "@/lib/constants/settings-keys";
import {
  defaultHighIncomeLine,
  effectiveHighIncomeLine,
} from "@/lib/pure/paycheck/high-income-line";
import { getAllPeople } from "@/server/data/people";
import { thisYearFilingStatus } from "@/server/services/tax/filing-status";
import { loadActiveRetirementSettings } from "@/server/data/retirement-settings";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import type { Db } from "@/lib/db";
import { readsOf, type RequestScope } from "@/server/data/request-scope";
import { listAppSettings } from "@/server/data/settings";

type Ctx = { db: Db; scope: RequestScope };

/** Every app setting: one read the request's line and savings rate reading share. */
export const requestAppSettings = ({ db, scope }: Ctx) =>
  db === scope.db ? scope.load(listAppSettings) : listAppSettings(db);

/** Built once per request and day. */
export function householdHighIncomeLine(ctx: Ctx) {
  const { db, scope } = ctx;
  const shared = db === scope.db;
  const build = async () => {
    const [appSettings, people] = await Promise.all([
      requestAppSettings(ctx),
      shared ? scope.load(getAllPeople) : getAllPeople(db),
    ]);
    const settings = await loadActiveRetirementSettings(
      shared ? scope : readsOf(db),
      appSettings,
      getPrimaryPerson([...people])?.id ?? null,
    );
    const { status } = thisYearFilingStatus(
      appSettings,
      settings?.filingStatus,
    );
    return defaultHighIncomeLine(status, people.length);
  };
  if (!shared) return build();
  return scope.share(`high-income-line:${JSON.stringify(scope.today)}`, build);
}

/** The line in effect on the server: the saved setting when set, else the household's
 *  default. The savings rate reading and the milestones read it. */
export async function highIncomeLineInEffect(ctx: Ctx) {
  const [rows, line] = await Promise.all([
    requestAppSettings(ctx),
    householdHighIncomeLine(ctx),
  ]);
  const saved = rows.find((r) => r.key === SK_HIGH_INCOME_THRESHOLD);
  return effectiveHighIncomeLine(saved?.value ?? null, line.threshold);
}
