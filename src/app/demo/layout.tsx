/** The demo chooser exists only on a demo-only server: a household install answers 404. */
import { notFound } from "next/navigation";
import { connection } from "next/server";

export default async function DemoLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Read from the running server's environment, never the build machine's.
  await connection();
  if (process.env.DEMO_ONLY !== "true") notFound();
  return children;
}
