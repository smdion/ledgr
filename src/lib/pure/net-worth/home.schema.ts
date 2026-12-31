import { z } from "zod/v4";
import { zNonNegativeDecimal } from "@/lib/utils/zod-fields";

/** The home as a save sends it. The purchase price is asked for: without it the home's cost basis
 *  would be its improvements alone. */
export const zHome = z.object({
  purchasePrice: zNonNegativeDecimal,
  /** Null: worth its purchase price. */
  estimatedValue: zNonNegativeDecimal.nullable(),
});
