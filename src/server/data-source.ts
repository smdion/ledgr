/**
 * The one answer to "whose data does this request read and write?" for tRPC
 * (trpc.ts puts it on the context), the chat, the versions routes and the
 * dashboard layout. Nothing else reads the demo cookie to decide it.
 */
import { cookies } from "next/headers";
import { isPostgres } from "@/lib/db/dialect";
import {
  DEMO_COOKIE,
  isDemoProfileSlug,
  type DemoProfileSlug,
} from "@/lib/demo/slugs";

export type DataSource =
  | { kind: "household" }
  | { kind: "demo"; profile: DemoProfileSlug }
  /** A DEMO_ONLY server's request with no demo profile chosen: no data. */
  | { kind: "none" };

/** Whether a household install can open the demo: each demo household is a PostgreSQL schema. */
export const demoOpensHere = (): boolean => isPostgres();

/** The data source of the request being served. A household install on SQLite has no
 *  demo schemas, so a demo cookie left in the browser names none there. A demo-only
 *  server on SQLite serves its one database as the chosen demo. */
export async function requestDataSource(): Promise<DataSource> {
  const demoOnly = process.env.DEMO_ONLY === "true";
  if (!demoOnly && !demoOpensHere()) return { kind: "household" };
  const slug = (await cookies()).get(DEMO_COOKIE)?.value;
  if (slug && isDemoProfileSlug(slug)) return { kind: "demo", profile: slug };
  return { kind: demoOnly ? "none" : "household" };
}
