import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { auth } from "@/server/auth";
import { getSessionUserLabel } from "@/server/trpc";
import { versionRouteCaller } from "@/server/services/versions/route-gate";
import { importBackup } from "@/lib/db/backup/version-logic";
import type { BackupData } from "@/lib/db/backup/backup-writer";
import { withBodyLimit } from "@/lib/http/body-limit";
import { log } from "@/lib/logger";
import { dataWrite } from "@/server/data/data-write";
import { settleFirstRunGate } from "@/server/data/first-run";
import { loadHouseholdTimeZone } from "@/server/data/household-timezone";
import { BackupRefusal } from "@/lib/db/backup/backup-refusal";
import { renewAfterRestore } from "@/server/services/paycheck/net-pay-renewal";

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB
// The multipart wrapping around the file: its boundary lines and headers.
const MAX_REQUEST_SIZE = MAX_FILE_SIZE + 64 * 1024;
const MAX_STRING_LENGTH = 10_000; // guard against oversized string values in imported data
const MAX_JSON_DEPTH = 10; // guard against deeply nested JSONB structures

/** Zod schema for validating imported backup JSON structure. */
const backupDataSchema = z.object({
  schemaVersion: z.string().min(1).max(50),
  exportedAt: z.string().min(1).max(50),
  tables: z.record(
    z.string().max(100),
    z.array(z.record(z.string().max(200), z.unknown())),
  ),
  // Optional (older backups lack it); declared so validation keeps it and
  // importBackupPg can tell PG jsonb strings from SQLite-serialized ones.
  sourceDialect: z.enum(["postgres", "sqlite"]).optional(),
  // An export by someone who isn't an admin: today's logins, access and chat
  // settings and credentials stay, whoever imports it (installation-rows.ts).
  householdOnly: z.literal(true).optional(),
});

/** Recursively check that no string exceeds MAX_STRING_LENGTH and depth doesn't exceed MAX_JSON_DEPTH. */
function validateImportDepthAndSize(value: unknown, depth = 0): string | null {
  if (depth > MAX_JSON_DEPTH)
    return `Nested structure exceeds maximum depth of ${MAX_JSON_DEPTH}`;
  if (typeof value === "string" && value.length > MAX_STRING_LENGTH) {
    return `String value exceeds maximum length of ${MAX_STRING_LENGTH} characters`;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const err = validateImportDepthAndSize(item, depth + 1);
      if (err) return err;
    }
  } else if (value !== null && typeof value === "object") {
    for (const v of Object.values(value as Record<string, unknown>)) {
      const err = validateImportDepthAndSize(v, depth + 1);
      if (err) return err;
    }
  }
  return null;
}

/** An upload this route refuses, with the answer's status and message. */
class UploadRefusal extends Error {
  constructor(
    readonly status: 400 | 413,
    message: string,
  ) {
    super(message);
  }
}

const tooLarge = () => new UploadRefusal(413, "File too large (max 50MB)");

/** The uploaded file's text, refused past the size limit before it's all held. */
async function uploadedText(request: Request): Promise<string> {
  if (Number(request.headers.get("content-length")) > MAX_REQUEST_SIZE)
    throw tooLarge();
  const form = await withBodyLimit(
    request,
    MAX_REQUEST_SIZE,
    tooLarge(),
  ).formData();
  const file = form.get("file");
  if (!file || !(file instanceof File))
    throw new UploadRefusal(400, "No file uploaded");
  if (file.size > MAX_FILE_SIZE) throw tooLarge();
  return file.text();
}

function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new UploadRefusal(400, "Invalid JSON file");
  }
}

/** The uploaded backup, checked. Its own function, so the form, the file and the text are
 *  free again once it returns: only the backup is held through the import. */
async function readBackup(request: Request): Promise<BackupData> {
  const result = backupDataSchema.safeParse(
    parsedJson(await uploadedText(request)),
  );
  if (!result.success) {
    const issues = result.error.issues.map((i) => i.message).join("; ");
    throw new UploadRefusal(400, `Invalid backup format: ${issues}`);
  }
  // Depth and string sizes, beyond what Zod checks
  const problem = validateImportDepthAndSize(result.data.tables);
  if (problem) throw new UploadRefusal(400, `Invalid backup data: ${problem}`);
  return result.data;
}

export async function POST(request: Request) {
  if (process.env.DEMO_ONLY === "true") {
    return new Response("Forbidden: demo mode is read-only", { status: 403 });
  }

  try {
    const caller = await versionRouteCaller("import", auth);
    if (caller instanceof Response) return caller;

    const backup = await readBackup(request);

    // Anyone but an admin leaves logins, access and chat settings and credentials as they are.
    const importResult = await dataWrite(async () => {
      const imported = await importBackup(
        db as Parameters<typeof importBackup>[0],
        backup,
        {
          asAdmin: caller.asAdmin,
          mayNameAdminGroup: caller.mayNameAdminGroup,
          user: caller.session ? getSessionUserLabel(caller.session) : "dev",
        },
        // Failed too: the error can come after the settings are stored.
      ).finally(() => loadHouseholdTimeZone(db));
      await settleFirstRunGate(db, "import");
      await renewAfterRestore({ db, scope: { asOf: new Date() } });
      return imported;
    });

    return NextResponse.json({ ok: true, ...importResult });
  } catch (error) {
    if (error instanceof BackupRefusal)
      return NextResponse.json({ error: error.message }, { status: 400 });
    if (error instanceof UploadRefusal)
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    log("error", "import_failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { error: "An internal error occurred during import" },
      { status: 500 },
    );
  }
}
