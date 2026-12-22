/** The converters of tags 0006 to 0008, in journal order, for the registry
 *  (migration-converters.ts). */
// No import from migration-converters.ts, which registers these.
import { PROPERTY_TAX_YEARS_TAG_CONVERTERS } from "./v0114-property-tax-years";
import { CORRELATION_SOURCE_TAG_CONVERTERS } from "./v0114-correlation-source";
import { RETURN_SOURCE_TAG_CONVERTERS } from "./v0114-return-source";

export const V0114_TAG_CONVERTERS = {
  ...PROPERTY_TAX_YEARS_TAG_CONVERTERS,
  ...CORRELATION_SOURCE_TAG_CONVERTERS,
  ...RETURN_SOURCE_TAG_CONVERTERS,
} as const;
