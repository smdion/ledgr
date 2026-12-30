/** The tax-data files this install reads, and the income tax rate tables in them. The Projection
 *  loads this module, so it stays free of the file checks and their display text: its code is part
 *  of the engine's hash. */
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { RateTables } from "@/lib/pure/tax/rate-tables";
import {
  isCompleteTaxDataYear,
  type TaxDataFile,
} from "@/lib/db/migrate/reference-reconcile-core";
import {
  approvedCommunityFile,
  readTaxDataFile,
} from "@/lib/db/migrate/reference-data";
import type { Db } from "@/lib/db";

type InstalledTaxFiles = {
  /** The shipped file, then any newer approved community update: later ones win. */
  files: readonly TaxDataFile[];
  /** Each complete year's income tax rate tables: the files hold them, no table stores them. */
  rateTables: RateTables;
};

let cached: { version: number; installed: InstalledTaxFiles } | undefined;

/** Read again only when the approved version changes: until then, the same object. */
export async function installedTaxFiles(db: Db): Promise<InstalledTaxFiles> {
  const applied = await db
    .select({ version: schema.taxDataUpdates.dataVersion })
    .from(schema.taxDataUpdates)
    .where(eq(schema.taxDataUpdates.status, "applied"));
  // 0 with none approved.
  const version = Math.max(0, ...applied.map((update) => update.version));
  if (cached?.version !== version) {
    const shippedFile = readTaxDataFile();
    const community = await approvedCommunityFile(db, shippedFile.dataVersion);
    const files = [shippedFile, ...(community ? [community] : [])];
    cached = {
      version,
      installed: {
        files,
        rateTables: Object.fromEntries(
          files.flatMap((f) =>
            Object.entries(f.years).flatMap(([y, d]) =>
              d.incomeTax && isCompleteTaxDataYear(d)
                ? [[y, d.incomeTax.brackets]]
                : [],
            ),
          ),
        ),
      },
    };
  }
  return cached.installed;
}

/** The income tax rate tables this install has, by year. A withholding table edited in Settings
 *  doesn't change them. */
export async function incomeTaxRateTables(db: Db): Promise<RateTables> {
  return (await installedTaxFiles(db)).rateTables;
}
