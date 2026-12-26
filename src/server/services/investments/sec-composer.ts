/**
 * A fund's composition from its N-PORT filing, from the cache or SEC,
 * looking through the registered funds it holds.
 */
import "server-only";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { log } from "@/lib/logger";
import {
  composeFund,
  isFundHolding,
  normalizeSeriesName,
  type Composition,
  type HoldingResolution,
} from "@/lib/pure/investments/sec-composition";
import type { RegistryIndex } from "@/lib/pure/investments/sec-identity";
import { SecRateLimitError, fetchNport, listFilings } from "@/lib/sec/client";
import type { EdgarFiling } from "@/lib/sec/schemas";
import type { Db } from "@/lib/db";

const MAX_LOOK_THROUGH_DEPTH = 2;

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

function fromRow(r: typeof schema.secFilingCache.$inferSelect): Composition {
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

export class Composer {
  constructor(
    private db: Db,
    private contact: string,
    private index: RegistryIndex,
  ) {}

  /** Composition of a series' filing, from the cache or SEC, looking through funds it holds. */
  async compose(
    seriesId: string,
    filing: EdgarFiling,
    depth: number,
  ): Promise<{
    composition: Composition;
    periodDate: string;
    lei: string | null;
  }> {
    const [cached] = await this.db
      .select()
      .from(schema.secFilingCache)
      .where(eq(schema.secFilingCache.accession, filing.accession));
    if (cached)
      return {
        composition: fromRow(cached),
        periodDate: cached.periodEnd,
        lei: null,
      };

    const nport = await fetchNport(this.contact, filing);
    const resolutions: HoldingResolution[] = [];
    for (const h of nport.holdings) {
      const underlying =
        depth < MAX_LOOK_THROUGH_DEPTH && h.pctVal > 0
          ? this.index.seriesByName.get(normalizeSeriesName(h.name))
          : undefined;
      if (underlying && underlying !== seriesId) {
        resolutions.push(await this.lookThrough(underlying, h.lei, depth + 1));
      } else if (isFundHolding(h)) {
        // A fund we can't look through (private master, unmatched, too deep);
        // its own tags say only "equity, US", so leave it unknown.
        resolutions.push({ kind: "unresolved_fund" });
      } else {
        resolutions.push({ kind: "security" });
      }
    }
    const composition = composeFund(nport.holdings, (i) => resolutions[i]!);
    const periodDate = nport.periodDate;
    await this.db
      .insert(schema.secFilingCache)
      .values({
        accession: filing.accession,
        seriesId,
        periodEnd: periodDate,
        ...toRow(composition),
      })
      .onConflictDoNothing();
    return { composition, periodDate, lei: nport.seriesLei };
  }

  /** A holding named like a registered fund: confirmed by LEI, else unresolved. */
  private async lookThrough(
    seriesId: string,
    holdingLei: string | null,
    depth: number,
  ): Promise<HoldingResolution> {
    if (!holdingLei) return { kind: "unresolved_fund" };
    try {
      const filing = latest(
        await listFilings(this.contact, seriesId, "NPORT-P"),
      );
      if (!filing) return { kind: "unresolved_fund" };
      const { composition, lei } = await this.compose(seriesId, filing, depth);
      // A cached composition carries no LEI; its first fetch was confirmed.
      if (lei !== null && lei !== holdingLei)
        return { kind: "unresolved_fund" };
      return { kind: "fund", composition };
    } catch (err) {
      if (err instanceof SecRateLimitError) throw err;
      log("warn", "sec_look_through_failed", {
        seriesId,
        error: err instanceof Error ? err.message : String(err),
      });
      return { kind: "unresolved_fund" };
    }
  }
}
