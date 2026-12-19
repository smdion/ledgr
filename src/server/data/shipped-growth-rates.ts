/** The shipped growth rates (reference-data/return-rates.json), read once per process. A read
 *  that throws is not kept, so the next call reads the file again. */
import {
  readReturnRatesFile,
  type ReturnRatesFile,
} from "@/lib/db/migrate/reference-return-rates";

let shipped: ReturnRatesFile | undefined;

export const shippedGrowthRates = () => (shipped ??= readReturnRatesFile());
