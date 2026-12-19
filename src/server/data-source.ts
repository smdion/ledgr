/**
 * The one answer to "whose data does this request read and write?" for tRPC
 * (trpc.ts puts it on the context), the chat, the versions routes and the
 * dashboard layout. Nothing else reads the demo cookie to decide it.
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

/** The data source of the request being served. */
export async function requestDataSource(): Promise<DataSource> {
  const slug = (await cookies()).get(DEMO_COOKIE)?.value;
  if (slug && isDemoProfileSlug(slug)) return { kind: "demo", profile: slug };
  return { kind: process.env.DEMO_ONLY === "true" ? "none" : "household" };
}
