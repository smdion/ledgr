/**
 * Weekly SEC fund-facts refresh: expense ratio and composition for every held
 * fund. Unlisted funds get an unconfirmed stand-in, fetched only once confirmed.
 * A 403/429 stops the run and the last stored facts stay.
 */
import "server-only";
import { and, eq, inArray, isNull, lt, or } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { StandInPreview } from "@/lib/config/enum-values";
import { log } from "@/lib/logger";
import { EMPTY_BUCKETS } from "@/lib/pure/investments/sec-composition";
import {
  buildRegistryIndex,
  suggestStandIn,
  type RegistryIndex,
} from "@/lib/pure/investments/sec-identity";
import { getSecContact } from "@/lib/sec/connection";
import {
  SecRateLimitError,
  fetchExpenseRatios,
  fetchFundTickers,
  fetchRegistry,
  listFilings,
} from "@/lib/sec/client";
import { userMessageFor } from "@/lib/budget-api/errors";
import type { Db } from "@/lib/db";
import { writeStamp } from "@/lib/utils/clock";
import {
  Composer,
  dropOutdatedReads,
  latest,
  readerOutdated,
  toRow,
  worthStoring,
} from "./sec-composer";

const CHECK_EVERY_MS = 7 * 24 * 60 * 60 * 1000;
const LAST_RUN_KEY = "sec_facts_last_run";
const LAST_ERROR_KEY = "sec_facts_last_error";

type SecFactsSummary = {
  checked: number;
  updated: number;
  unresolved: number;
  stoppedBySec: boolean;
  errors: string[];
};

/** What a user reads about a failure: the service sentence, else its message. */
function said(err: unknown): string {
  return (
    userMessageFor(err) ?? (err instanceof Error ? err.message : String(err))
  );
}

async function setSetting(db: Db, key: string, value: string | null) {
  if (value === null) {
    await db.delete(schema.appSettings).where(eq(schema.appSettings.key, key));
    return;
  }
  await db
    .insert(schema.appSettings)
    .values({ key, value })
    .onConflictDoUpdate({ target: schema.appSettings.key, set: { value } });
}

export async function getSecFactsStatus(db: Db): Promise<{
  lastRun: string | null;
  lastError: string | null;
}> {
  const rows = await db
    .select()
    .from(schema.appSettings)
    .where(inArray(schema.appSettings.key, [LAST_RUN_KEY, LAST_ERROR_KEY]));
  const get = (k: string) => {
    const v = rows.find((r) => r.key === k)?.value;
    return typeof v === "string" ? v : null;
  };
  return { lastRun: get(LAST_RUN_KEY), lastError: get(LAST_ERROR_KEY) };
}

/** Whether the weekly refresh is due (persisted, so it survives restarts), or
 *  what is stored was read by an earlier version of the reader. */
export async function secFactsRefreshDue(db: Db, now: Date) {
  const { lastRun } = await getSecFactsStatus(db);
  if (!lastRun || (await readerOutdated(db))) return true;
  return now.getTime() - Date.parse(lastRun) >= CHECK_EVERY_MS;
}

export async function syncSecurityFacts(
  db: Db,
  options: { force?: boolean; now: Date; securityIds?: number[] },
): Promise<SecFactsSummary> {
  const { now } = options;
  const summary: SecFactsSummary = {
    checked: 0,
    updated: 0,
    unresolved: 0,
    stoppedBySec: false,
    errors: [],
  };
  const contact = await getSecContact(db);
  if (!contact) return summary;
  if (await readerOutdated(db)) {
    // Every fund is due again, so the weekly run is too.
    await setSetting(db, LAST_RUN_KEY, null);
    await dropOutdatedReads(db);
  }
  const s = schema.securities;
  const due = await db
    .select()
    .from(s)
    .where(
      options.securityIds
        ? inArray(s.id, options.securityIds)
        : options.force
          ? undefined
          : or(
              isNull(s.factsCheckedAt),
              lt(s.factsCheckedAt, new Date(now.getTime() - CHECK_EVERY_MS)),
              // A suggested stand-in nobody has previewed yet (e.g. one
              // suggested before previews existed) shouldn't wait a week.
              and(
                eq(s.factsBasis, "standin"),
                isNull(s.standinConfirmedAt),
                isNull(s.standinPreview),
              ),
            ),
    );
  try {
    if (due.length > 0) {
      const index = buildRegistryIndex(
        await fetchRegistry(contact, now),
        await fetchFundTickers(contact),
      );
      const composer = new Composer(db, contact, index);
      for (const sec of due) {
        summary.checked++;
        try {
          const updated = await refreshOne(
            db,
            contact,
            index,
            composer,
            sec,
            now,
          );
          if (updated === null) summary.unresolved++;
          else summary.updated += updated;
        } catch (err) {
          if (err instanceof SecRateLimitError) throw err;
          summary.errors.push(`${sec.ticker ?? sec.name}: ${said(err)}`);
        }
      }
    }
    if (!options.securityIds)
      await setSetting(db, LAST_RUN_KEY, now.toISOString());
    await setSetting(
      db,
      LAST_ERROR_KEY,
      summary.errors.length ? summary.errors.slice(0, 5).join("; ") : null,
    );
  } catch (err) {
    // The last run stays unset, so the next one tries again.
    if (!(err instanceof SecRateLimitError)) {
      await setSetting(db, LAST_ERROR_KEY, said(err));
      throw err;
    }
    summary.stoppedBySec = true;
    await setSetting(
      db,
      LAST_ERROR_KEY,
      `${err.message}. Stopped this run; the last stored facts are kept.`,
    );
  }
  log("info", "sec_facts_sync", { ...summary, errors: summary.errors.length });
  return summary;
}

/** Refresh one fund. Returns rows written, or null when it has no SEC source yet. */
async function refreshOne(
  db: Db,
  contact: string,
  index: RegistryIndex,
  composer: Composer,
  sec: typeof schema.securities.$inferSelect,
  now: Date,
): Promise<number | null> {
  const s = schema.securities;
  // 1. Identity: its own registration, or a suggested stand-in (unconfirmed).
  if (!sec.secSeriesId && !sec.factsSeriesId && sec.factsBasis !== "none") {
    const symbol = (sec.ticker ?? sec.sourceSymbol ?? "").toUpperCase();
    const own = symbol ? index.byTicker.get(symbol) : undefined;
    if (own) {
      Object.assign(sec, {
        secSeriesId: own.seriesId,
        secClassId: own.classId,
        factsSeriesId: own.seriesId,
        factsClassId: own.classId,
        factsSeriesName: index.series.get(own.seriesId)?.name ?? null,
        factsBasis: "exact" as const,
      });
    } else {
      const suggestion = suggestStandIn(
        sec.sourceDescription ?? sec.name,
        index,
      );
      if (suggestion)
        Object.assign(sec, {
          factsSeriesId: suggestion.seriesId,
          factsSeriesName: suggestion.name,
          factsClassId:
            index.series.get(suggestion.seriesId)?.classIds[0] ?? null,
          factsBasis: "standin" as const,
          standinConfirmedAt: null,
        });
    }
    await db
      .update(s)
      .set({
        secSeriesId: sec.secSeriesId,
        secClassId: sec.secClassId,
        factsSeriesId: sec.factsSeriesId,
        factsClassId: sec.factsClassId,
        factsSeriesName: sec.factsSeriesName,
        factsBasis: sec.factsBasis,
      })
      .where(eq(s.id, sec.id));
  }

  // SEC confirmed the symbol (its own registration), so it's a validated
  // ticker — record it unless another fund already holds it.
  const symbol = (sec.ticker ?? sec.sourceSymbol ?? "").toUpperCase();
  if (!sec.ticker && sec.secSeriesId && symbol) {
    const [taken] = await db
      .select({ id: s.id })
      .from(s)
      .where(eq(s.ticker, symbol));
    if (!taken)
      await db.update(s).set({ ticker: symbol }).where(eq(s.id, sec.id));
  }

  // A suggested stand-in isn't used until the household confirms it, but
  // what its filings say is fetched now so they can judge it.
  if (
    sec.factsBasis === "standin" &&
    sec.standinConfirmedAt === null &&
    sec.factsSeriesId
  ) {
    const previous = sec.standinPreview ?? null;
    let preview: StandInPreview;
    try {
      preview = await previewStandIn(
        contact,
        composer,
        index.series.get(sec.factsSeriesId)?.classIds ?? [],
        sec.factsSeriesId,
        previous,
        now,
      );
    } catch (err) {
      // A failed preview never stops this fund's refresh: keep what was
      // known and say why the check failed. Only SEC throttling ends the run.
      if (err instanceof SecRateLimitError) throw err;
      const message = err instanceof Error ? err.message : String(err);
      log("warn", "standin_preview_failed", { securityId: sec.id, message });
      preview = {
        coverage: previous?.coverage ?? null,
        mix: previous?.mix ?? null,
        expenseRatio: previous?.expenseRatio ?? null,
        asOf: previous?.asOf ?? null,
        nportAccession: previous?.nportAccession ?? null,
        ncsrAccession: previous?.ncsrAccession ?? null,
        checkedAt: now.toISOString(),
        error: said(err),
      };
    }
    // Only while it's still this same, unconfirmed suggestion — a confirm or
    // reject during the run clears the preview, and it stays cleared.
    await db
      .update(s)
      .set({ standinPreview: preview })
      .where(
        and(
          eq(s.id, sec.id),
          eq(s.factsBasis, "standin"),
          isNull(s.standinConfirmedAt),
          eq(s.factsSeriesId, sec.factsSeriesId),
        ),
      );
  }

  const usable =
    sec.factsSeriesId &&
    (sec.factsBasis === "exact" || sec.standinConfirmedAt !== null);
  let written = 0;
  if (usable) {
    const f = schema.securityFacts;
    const stored = await db.select().from(f).where(eq(f.securityId, sec.id));
    const known = new Set(stored.map((r) => r.accession));
    // 2. Composition from the latest N-PORT.
    const nport = latest(
      await listFilings(contact, sec.factsSeriesId!, "NPORT-P"),
    );
    if (!nport) {
      // Money market funds report on N-MFP instead of N-PORT; by rule they
      // hold cash-like instruments only.
      const nmfp = latest(
        await listFilings(contact, sec.factsSeriesId!, "N-MFP"),
      );
      if (nmfp && !known.has(nmfp.accession)) {
        await upsertFact(db, {
          securityId: sec.id,
          source: "sec_nmfp",
          asOf: nmfp.filingDate,
          secSeriesId: sec.factsSeriesId!,
          accession: nmfp.accession,
          ...toRow({ ...EMPTY_BUCKETS, cash: 1, coverage: 1 }),
        });
        written++;
      }
    } else {
      // From the cache, unless a stop or a failed request cut the last reading short.
      const read = await composer.compose(sec.factsSeriesId!, nport);
      if (worthStoring(read, nport.accession, stored)) {
        await upsertFact(db, {
          securityId: sec.id,
          source: "sec_nport",
          asOf: read.periodDate,
          secSeriesId: sec.factsSeriesId!,
          accession: nport.accession,
          ...toRow(read.composition),
        });
        written++;
      }
    }
    // 3. Expense ratio from the latest shareholder report.
    if (sec.factsClassId) {
      const report = latest(
        await listFilings(contact, sec.factsClassId, "N-CSR"),
      );
      if (report && !known.has(report.accession)) {
        const ratios = await fetchExpenseRatios(contact, report);
        let classId: string | null = sec.factsClassId;
        if (sec.factsBasis === "standin") {
          // A plan's version usually costs less than its retail stand-in: use the
          // stand-in's cheapest share class (an entered real fee still wins).
          const classes = index.series.get(sec.factsSeriesId!)?.classIds ?? [];
          classId =
            classes
              .filter((c) => ratios.has(c))
              .sort((a, b) => ratios.get(a)! - ratios.get(b)!)[0] ?? null;
          if (classId && classId !== sec.factsClassId)
            await db
              .update(s)
              .set({ factsClassId: classId })
              .where(eq(s.id, sec.id));
        }
        const er = classId ? (ratios.get(classId) ?? null) : null;
        if (er !== null) {
          await upsertFact(db, {
            securityId: sec.id,
            source: "sec_ncsr",
            asOf: report.filingDate,
            secSeriesId: sec.factsSeriesId!,
            accession: report.accession,
            expenseRatio: er.toFixed(6),
          });
          written++;
        }
      }
    }
  }
  await db.update(s).set({ factsCheckedAt: now }).where(eq(s.id, sec.id));
  return usable ? written : null;
}

/** What a stand-in's own filings say: coverage and mix (N-PORT), cheapest fee (N-CSR). */
async function previewStandIn(
  contact: string,
  composer: Composer,
  classIds: readonly string[],
  seriesId: string,
  previous: StandInPreview | null,
  now: Date,
): Promise<StandInPreview> {
  let coverage: number | null = null;
  let mix: StandInPreview["mix"] = null;
  let asOf: string | null = null;
  const nport = latest(await listFilings(contact, seriesId, "NPORT-P"));
  if (nport) {
    const { composition, periodDate } = await composer.compose(seriesId, nport);
    const { coverage: c, ...buckets } = composition;
    coverage = c;
    mix = buckets;
    asOf = periodDate;
  } else {
    const nmfp = latest(await listFilings(contact, seriesId, "N-MFP"));
    if (nmfp) {
      coverage = 1;
      mix = { ...EMPTY_BUCKETS, cash: 1 };
      asOf = nmfp.filingDate;
    }
  }
  let expenseRatio: number | null = null;
  const report = classIds[0]
    ? latest(await listFilings(contact, classIds[0], "N-CSR"))
    : null;
  if (report && previous?.ncsrAccession === report.accession) {
    expenseRatio = previous.expenseRatio;
  } else if (report) {
    const ratios = await fetchExpenseRatios(contact, report);
    const fees = classIds
      .map((c) => ratios.get(c))
      .filter((v): v is number => v !== undefined);
    if (fees.length > 0) expenseRatio = Math.min(...fees);
  }
  return {
    coverage,
    mix,
    expenseRatio,
    asOf,
    checkedAt: now.toISOString(),
    nportAccession: nport?.accession ?? null,
    ncsrAccession: report?.accession ?? null,
    error: null,
  };
}

async function upsertFact(
  db: Db,
  values: typeof schema.securityFacts.$inferInsert,
): Promise<void> {
  const f = schema.securityFacts;
  // An amended filing for the same period replaces the original.
  await db
    .insert(f)
    .values(values)
    .onConflictDoUpdate({
      target: [f.securityId, f.source, f.asOf],
      set: { ...values, fetchedAt: writeStamp() },
    });
}
