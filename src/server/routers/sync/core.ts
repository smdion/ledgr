/** Sync core router handling full data synchronization and sync preview generation between budget API and local data. */

import { createTRPCRouter } from "../../trpc";
import { syncAllProcedures } from "./sync-all";
import { previewProcedures } from "./preview";

export const syncCoreRouter = createTRPCRouter({
  ...syncAllProcedures,
  ...previewProcedures,
});
