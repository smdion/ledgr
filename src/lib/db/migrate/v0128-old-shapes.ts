/** The old-shapes tag, live and on restore: values in shapes older versions saved become the shape
 *  this version saves, each as the app already reads it. Every converter decides by the stored
 *  shape, so a restore of any backup, a new one included, can run them. */
// No import from migration-converters.ts, which registers these.
import { BASIS_BELOW_ZERO_CONVERTER } from "./v0128-basis-below-zero";
import { LUMP_SUM_SHAPE_CONVERTER } from "./v0128-lump-sum-shape";
import { UNUSED_LIMITS_CONVERTER } from "./v0128-unused-limits";
import { WHOLE_SPLITS_CONVERTER } from "./v0128-whole-splits";

/** @internal The old-shapes tag (tests import it; knip --production). */
export const OLD_SHAPES_TAG = "0028_v0128_old_shapes";

/** The tag's entry for MIGRATION_CONVERTERS. */
export const OLD_SHAPES_CONVERTERS = {
  [OLD_SHAPES_TAG]: [
    LUMP_SUM_SHAPE_CONVERTER,
    WHOLE_SPLITS_CONVERTER,
    UNUSED_LIMITS_CONVERTER,
    BASIS_BELOW_ZERO_CONVERTER,
  ],
} as const;
