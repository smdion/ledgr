import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { stateVersions } from "@/lib/db/schema";
import { createVersion } from "@/lib/db/backup/version-logic";
import {
  autoVersionTurn,
  readAutoVersionSchedule,
} from "@/lib/db/backup/auto-version-schedule";
import { log } from "@/lib/logger";
import { cronRoute } from "@/lib/auth/cron";
import { dataWrite } from "@/server/data/data-write";
import { listAppSettings } from "@/server/data/settings";

export async function GET(request: Request) {
  if (process.env.DEMO_ONLY === "true") {
    return NextResponse.json(
      { error: "Forbidden: demo mode is read-only" },
      { status: 403 },
    );
  }

  return cronRoute(request, () => dataWrite(createDailyVersion));
}

async function createDailyVersion(): Promise<Response> {
  try {
    const settings = await listAppSettings(db);
    const stored = (key: string) => settings.find((s) => s.key === key)?.value;
    const { runs } = readAutoVersionSchedule(
      stored("version_auto_schedule"),
      stored("version_auto_cron"),
    );
    const [latest] = await db
      .select({ name: stateVersions.name, createdAt: stateVersions.createdAt })
      .from(stateVersions)
      .where(eq(stateVersions.versionType, "auto"))
      .orderBy(desc(stateVersions.createdAt))
      .limit(1);
    // Local time: the household's zone, which server date math runs in.
    const turn = autoVersionTurn(runs, new Date(), latest ?? null);
    if (!turn.due)
      return NextResponse.json({ skipped: true, reason: turn.reason });

    const version = await createVersion(
      db as Parameters<typeof createVersion>[0],
      {
        name: turn.name,
        type: "auto",
        createdBy: "system (cron)",
      },
    );

    return NextResponse.json({ ok: true, version });
  } catch (error) {
    log("error", "daily_version_failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { error: "An internal error occurred during version creation" },
      { status: 500 },
    );
  }
}
