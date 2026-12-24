import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { cronRoute } from "@/lib/auth/cron";
import { dataWrite } from "@/server/data/data-write";
import { netPayInputChanged } from "@/server/services/paycheck/net-pay-renewal";

/** A new year's tax tables move net pay with no write: the saved extra-paycheck net pay, renewed.
 *  Fetched by instrumentation.node.ts once the household's year changes. */
export async function GET(request: Request) {
  if (process.env.DEMO_ONLY === "true") {
    return NextResponse.json(
      { error: "Forbidden: demo mode is read-only" },
      { status: 403 },
    );
  }
  return cronRoute(request, async () => {
    const asOf = new Date();
    await dataWrite(() => netPayInputChanged({ db, scope: { asOf } }));
    return NextResponse.json({ ok: true });
  });
}
