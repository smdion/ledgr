/**
 * The one answer to "whose data does this request read and write?" for tRPC
 * (trpc.ts puts it on the context) and the dashboard layout. Nothing else
 * reads the demo cookie to decide it.
 */
import { cookies } from "next/headers";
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

/** The data source of the request being served. Only a demo-only server opens a demo: a
 *  household install serves the household, whatever demo cookie the browser still holds. On
 *  SQLite a demo-only server serves its one database as the chosen demo. */
export async function requestDataSource(): Promise<DataSource> {
  if (process.env.DEMO_ONLY !== "true") return { kind: "household" };
  const slug = (await cookies()).get(DEMO_COOKIE)?.value;
  if (slug && isDemoProfileSlug(slug)) return { kind: "demo", profile: slug };
  return { kind: "none" };
}
