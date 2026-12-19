/**
 * SEC connection — the contact SEC requires in every request's User-Agent
 * (its fair-access policy). One api_connections row (service = "sec") with
 * the contact in an encrypted envelope (lib/db/encrypted-connection.ts).
 */
import "server-only";
import type { Db } from "@/lib/db";
import { encryptedConnection } from "@/lib/db/encrypted-connection";
import { readStoredCredentials } from "@/lib/db/stored-credentials";

const SEC_SERVICE = "sec";
const sec = encryptedConnection(SEC_SERVICE);

/** The contact, or null when SEC isn't set up or its contact can't be read:
 *  either way nothing is fetched, and Settings names an unreadable one. */
export async function getSecContact(db: Db): Promise<string | null> {
  const saved = await readStoredCredentials(db, SEC_SERVICE);
  return saved.status === "ok" ? saved.config.contactEmail : null;
}

export const saveSecConnection = (db: Db, contactEmail: string) =>
  sec.save(db, { contactEmail });

export const removeSecConnection = sec.remove;
