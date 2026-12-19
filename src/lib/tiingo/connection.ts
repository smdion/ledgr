/**
 * Tiingo connection storage — one api_connections row (service = "tiingo")
 * holding the API key in an encrypted envelope (lib/db/encrypted-connection.ts).
 */
import "server-only";
import type { Db } from "@/lib/db";
import { encryptedConnection } from "@/lib/db/encrypted-connection";
import { readStoredCredentials } from "@/lib/db/stored-credentials";

const TIINGO_SERVICE = "tiingo";
const tiingo = encryptedConnection(TIINGO_SERVICE);

/** The API key, or null when none is saved or it can't be read: either way
 *  nothing is fetched, and Settings names an unreadable one. */
export async function getTiingoApiKey(db: Db): Promise<string | null> {
  const saved = await readStoredCredentials(db, TIINGO_SERVICE);
  return saved.status === "ok" ? saved.config.apiKey : null;
}

export const saveTiingoConnection = (db: Db, apiKey: string) =>
  tiingo.save(db, { apiKey });

export const removeTiingoConnection = tiingo.remove;
