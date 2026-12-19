/** One eval case's household on a fresh test database, ready for its questions: seeded, with
 *  what it did on its pages done, the request context and the page's caller. The importing
 *  test file imports the router mocks first. */
import type { Context } from "@/server/trpc";
import { createViewerSessionWithPermissions } from "../../../routers/setup";
import { createTestCaller } from "../../../routers/setup-app";
import type { EvalCase } from "./cases";
import { couple, HOUSEHOLDS } from "./households";

/** A viewer who can see Benchmarks, which the asset mix reads. */
const viewerSession = createViewerSessionWithPermissions(["portfolio"]);

export async function openCase(evalCase: EvalCase) {
  const { db, rawDb, caller, cleanup } = await createTestCaller(viewerSession);
  const { household, retirementMoney } = evalCase;
  if (retirementMoney === undefined) await HOUSEHOLDS[household](db);
  else await couple(db, {}, retirementMoney);
  await evalCase.before?.(caller);
  const ctx: Context = {
    db: rawDb,
    session: viewerSession,
    source: { kind: "household" },
  };
  return { ctx, db, page: caller, cleanup };
}
