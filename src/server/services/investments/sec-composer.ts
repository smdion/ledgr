/**
 * A fund's composition from its N-PORT filing, from the cache or SEC,
 * looking through the registered funds it holds.
 */
import "server-only";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { log } from "@/lib/logger";
import {
  classifyByTags,
  composeFund,
  isDerivative,
  isFundHolding,
  isLongPosition,
  normalizeSeriesName,
  type Composition,
  type HoldingResolution,
  type NportHolding,
} from "@/lib/pure/investments/sec-composition";
import {
  nearestSeries,
  type RegistryIndex,
} from "@/lib/pure/investments/sec-identity";
import {
  SecRateLimitError,
  fetchNport,
  fetchNportHeader,
  listFilings,
} from "@/lib/sec/client";
import type { EdgarFiling, NportHeader } from "@/lib/sec/schemas";
import type { Db } from "@/lib/db";

/** How many levels of held funds one read goes down. A cached fund is whole, so it can add deeper ones. */
const MAX_LOOK_THROUGH_DEPTH = 4;
/** How many similarly named funds are asked for their LEI. */
const NEAR_NAMES_TRIED = 3;
/** Funds report quarterly; holdings further apart than this don't describe the same fund. */
const MAX_PERIOD_GAP_MS = 184 * 24 * 60 * 60 * 1000;

/** Raise it when a change here, in `composeFund`, in the N-PORT parser or in
 *  `sec-identity.ts` reads a filing differently. */
const READER_VERSION = 2;
const READER_VERSION_KEY = "sec_facts_reader_version";

export function toRow(c: Composition) {
  const f = (n: number) => n.toFixed(6);
  return {
    usEquityPct: f(c.us_equity),
    intlEquityPct: f(c.intl_equity),
    usBondPct: f(c.us_bond),
    intlBondPct: f(c.intl_bond),
    tipsPct: f(c.tips),
    cashPct: f(c.cash),
    otherPct: f(c.other),
    coverage: f(c.coverage),
  };
}

type StoredComposition = {
  [K in keyof ReturnType<typeof toRow>]: string | null;
};

/**
 * Whether a reading of a filing says something new to store. After a failed
 * request, a stored mix that knows more is kept, but only for as long as it
 * still describes the fund (`MAX_PERIOD_GAP_MS`).
 */
export function worthStoring(
  read: Reading<{ composition: Composition; periodDate: string }>,
  accession: string,
  stored: (typeof schema.securityFacts.$inferSelect)[],
): boolean {
  const mixes = stored
    .filter((r) => r.source === "sec_nport")
    .sort((a, b) => b.asOf.localeCompare(a.asOf));
  const now = toRow(read.composition);
  const before = mixes.find((r) => r.accession === accession);
  const kept = before ?? mixes[0];
  if (
    read.unread === "failed" &&
    kept &&
    periodGap(kept.asOf, read.periodDate) <= MAX_PERIOD_GAP_MS &&
    fromRow(kept).coverage > Number(now.coverage)
  )
    return false;
  return (
    !before || JSON.stringify(now) !== JSON.stringify(toRow(fromRow(before)))
  );
}

function fromRow(r: StoredComposition): Composition {
  const n = (v: string | null) => Number(v ?? 0);
  return {
    us_equity: n(r.usEquityPct),
    intl_equity: n(r.intlEquityPct),
    us_bond: n(r.usBondPct),
    intl_bond: n(r.intlBondPct),
    tips: n(r.tipsPct),
    cash: n(r.cashPct),
    other: n(r.otherPct),
    coverage: n(r.coverage),
  };
}

/** Newest filing; an amendment for the same period counts as newer. */
export function latest(filings: EdgarFiling[]): EdgarFiling | undefined {
  return [...filings].sort((a, b) =>
    b.filingDate.localeCompare(a.filingDate),
  )[0];
}

/** Whether what is stored was read by an earlier version of this reader. */
export async function readerOutdated(db: Db): Promise<boolean> {
  const [row] = await db
    .select({ value: schema.appSettings.value })
    .from(schema.appSettings)
    .where(eq(schema.appSettings.key, READER_VERSION_KEY));
  return row?.value !== READER_VERSION;
}

/**
 * Drops the filings an earlier reader version read and makes every fund due.
 * The version is written last, so an interrupted drop runs again.
 */
export async function dropOutdatedReads(db: Db): Promise<void> {
  await db.delete(schema.secFilingCache);
  await db.update(schema.securities).set({ factsCheckedAt: null });
  await db
    .insert(schema.appSettings)
    .values({ key: READER_VERSION_KEY, value: READER_VERSION })
    .onConflictDoUpdate({
      target: schema.appSettings.key,
      set: { value: READER_VERSION },
    });
}

/**
 * What a reading left unread. "cut": a depth or cycle stop, final for this
 * fund but not for one that holds it. "failed": a report couldn't be fetched or
 * read, so the next run asks again.
 */
type Unread = "none" | "cut" | "failed";
type Reading<T> = T & { unread: Unread };
type Located = { seriesId: string; filing: EdgarFiling; header: NportHeader };

const UNKNOWN: HoldingResolution = { kind: "unresolved_fund" };

export class Composer {
  /** The newest report of each held fund looked up in this run: its filing and header. */
  private reports = new Map<string, Located | null | "failed">();

  constructor(
    private db: Db,
    private contact: string,
    private index: RegistryIndex,
  ) {}

  /**
   * Composition of a series' filing, from the cache or SEC, looking through
   * funds it holds. `parents` are the funds being looked through to reach it.
   */
  async compose(
    seriesId: string,
    filing: EdgarFiling,
    parents: readonly string[] = [],
  ): Promise<Reading<{ composition: Composition; periodDate: string }>> {
    const [cached] = await this.db
      .select()
      .from(schema.secFilingCache)
      .where(eq(schema.secFilingCache.accession, filing.accession));
    if (cached)
      return {
        composition: fromRow(cached),
        periodDate: cached.periodEnd,
        unread: "none",
      };

    const { holdings, periodDate } = await fetchNport(this.contact, filing);
    const path = [...parents, seriesId];
    const resolutions: HoldingResolution[] = [];
    let unread: Unread = "none";
    for (const h of holdings) {
      const r = await this.resolve(h, periodDate, path);
      if (unread !== "failed" && r.unread !== "none") unread = r.unread;
      resolutions.push(r.resolution);
    }
    const composition = composeFund(holdings, (i) => resolutions[i]!);
    if (unread === "none")
      await this.db
        .insert(schema.secFilingCache)
        .values({
          accession: filing.accession,
          seriesId,
          periodEnd: periodDate,
          ...toRow(composition),
        })
        .onConflictDoNothing();
    return { composition, periodDate, unread };
  }

  /** What one holding is: a security, a fund looked through, or a fund left unknown. */
  private async resolve(
    h: NportHolding,
    periodDate: string,
    path: readonly string[],
  ): Promise<Reading<{ resolution: HoldingResolution }>> {
    const titled = this.seriesNamed(h.title);
    const named = this.seriesNamed(h.name);
    // A derivative on a fund isn't the fund, and a money market fund is cash
    // by its own tag, whatever either is called.
    if (
      !isLongPosition(h) ||
      isDerivative(h) ||
      classifyByTags(h) === "cash" ||
      !(titled || named || isFundHolding(h))
    )
      return { resolution: { kind: "security" }, unread: "none" };
    // Without an LEI, SEC's tags say only "equity, US": the fund stays unknown.
    if (!h.lei) return { resolution: UNKNOWN, unread: "none" };
    if (path.length > MAX_LOOK_THROUGH_DEPTH)
      return { resolution: UNKNOWN, unread: "cut" };
    const fund = await this.locate(h, titled, named);
    if (fund === "failed") return { resolution: UNKNOWN, unread: "failed" };
    if (
      !fund ||
      periodGap(fund.header.periodDate, periodDate) > MAX_PERIOD_GAP_MS
    )
      return { resolution: UNKNOWN, unread: "none" };
    if (path.includes(fund.seriesId))
      return { resolution: UNKNOWN, unread: "cut" };
    const read = await this.attempt(fund.seriesId, () =>
      this.compose(fund.seriesId, fund.filing, path),
    );
    return read === "failed"
      ? { resolution: UNKNOWN, unread: "failed" }
      : {
          resolution: { kind: "fund", composition: read.composition },
          unread: read.unread,
        };
  }

  /** SEC refusing a request stops the run; any other failure is this fund's alone. */
  private async attempt<T>(
    seriesId: string,
    read: () => Promise<T>,
  ): Promise<T | "failed"> {
    try {
      return await read();
    } catch (err) {
      if (err instanceof SecRateLimitError) throw err;
      log("warn", "sec_look_through_failed", {
        seriesId,
        error: err instanceof Error ? err.message : String(err),
      });
      return "failed";
    }
  }

  private seriesNamed(name: string | null): string | undefined {
    return name === null
      ? undefined
      : this.index.seriesByName.get(normalizeSeriesName(name));
  }

  /**
   * The registered fund a holding is, confirmed by the LEI in that fund's own
   * filing: names only pick whom to ask, as the registry can list a former one.
   * A trust's LEI covers every fund it runs, so it needs the exact title too.
   */
  private async locate(
    h: NportHolding,
    titled: string | undefined,
    named: string | undefined,
  ): Promise<Located | null | "failed"> {
    const exact = [titled, named].filter((id) => id !== undefined);
    const near = [h.name, h.title]
      .filter((n) => n !== null)
      .flatMap((n) => nearestSeries(n, this.index))
      .sort((a, b) => b.score - a.score)
      .map((s) => s.seriesId)
      .filter((id) => !exact.includes(id));
    const tried = [...new Set(near)].slice(0, NEAR_NAMES_TRIED);
    let failed = false;
    for (const id of new Set([...exact, ...tried])) {
      const fund = await this.latestReport(id);
      if (fund === "failed") failed = true;
      else if (fund) {
        const { seriesLei, registrantLei } = fund.header;
        const matches =
          registrantLei === h.lei ? id === titled : seriesLei === h.lei;
        if (matches) return fund;
      }
    }
    return failed ? "failed" : null;
  }

  private async latestReport(
    seriesId: string,
  ): Promise<Located | null | "failed"> {
    const seen = this.reports.get(seriesId);
    if (seen !== undefined) return seen;
    const report = await this.attempt(seriesId, async () => {
      const filing = latest(
        await listFilings(this.contact, seriesId, "NPORT-P"),
      );
      if (!filing) return null;
      const header = await fetchNportHeader(this.contact, filing);
      return { seriesId, filing, header };
    });
    this.reports.set(seriesId, report);
    return report;
  }
}

function periodGap(a: string, b: string): number {
  return Math.abs(Date.parse(a) - Date.parse(b));
}
