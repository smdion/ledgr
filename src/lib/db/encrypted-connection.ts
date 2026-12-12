/**
 * Save and remove for one api_connections row whose credentials are stored
 * in an encrypted envelope: SimpleFIN, Tiingo, SEC and Anthropic. Reads go through
 * readStoredCredentials (lib/db/stored-credentials.ts).
 */
import "server-only";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { encryptJson } from "@/lib/crypto";
import type { Db } from "@/lib/db";
import type {
  CredentialConfig,
  CredentialService,
} from "@/lib/db/shapes/credentials";

export function encryptedConnection<S extends CredentialService>(service: S) {
  return {
    async save(db: Db, config: CredentialConfig<S>) {
      // eslint-disable-next-line @typescript-eslint/consistent-type-assertions, no-restricted-syntax -- the encrypted envelope is stored in the generic ApiConfig jsonb column
      const stored = encryptJson(config) as unknown as schema.ApiConfig;
      await db
        .insert(schema.apiConnections)
        .values({ service, config: stored })
        .onConflictDoUpdate({
          target: schema.apiConnections.service,
          set: { config: stored },
        });
    },
    async remove(db: Db) {
      await db
        .delete(schema.apiConnections)
        .where(eq(schema.apiConnections.service, service));
    },
  };
}
