/**
 * Anthropic connection storage for the in-app chat: one api_connections row
 * (service = "anthropic") holding the API key in an encrypted envelope
 * (lib/db/encrypted-connection.ts).
 */
import "server-only";
import type { Db } from "@/lib/db";
import { encryptedConnection } from "@/lib/db/encrypted-connection";
import { readStoredCredentials } from "@/lib/db/stored-credentials";

const ANTHROPIC_SERVICE = "anthropic";
const anthropic = encryptedConnection(ANTHROPIC_SERVICE);

/** The API key, or null when none is saved or it can't be read: either way
 *  the chat doesn't ask. */
export async function getAnthropicApiKey(db: Db): Promise<string | null> {
  const saved = await readStoredCredentials(db, ANTHROPIC_SERVICE);
  return saved.status === "ok" ? saved.config.apiKey : null;
}

export const saveAnthropicConnection = (db: Db, apiKey: string) =>
  anthropic.save(db, { apiKey });

export const removeAnthropicConnection = anthropic.remove;
