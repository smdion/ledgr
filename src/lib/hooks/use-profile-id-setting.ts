"use client";

import { usePersistedSetting } from "@/lib/hooks/use-persisted-setting";
import { storedInteger, storedRowId } from "@/lib/utils/stored-integer";

type Write<T> = {
  writeVia?: (value: T) => Promise<unknown>;
  browserOnly?: boolean;
  movesNoFigure?: true;
};

/** An integer setting (a budget column or a width) read however it was
 *  stored (storedInteger): a stored "1" reads as 1; `unset` (null when not
 *  given) when absent or not an integer. Row ids: useProfileIdSetting. */
export function useIntegerSetting(
  key: string,
  unset?: null,
  options?: Write<number | null>,
): [number | null, (value: number | null) => void, boolean];
export function useIntegerSetting(
  key: string,
  unset: number,
  options?: Write<number | null>,
): [number, (value: number) => void, boolean];
export function useIntegerSetting(
  key: string,
  unset: number | null = null,
  options?: Write<number | null>,
): [number | null, (value: number) => void, boolean] {
  const [value, setValue, loaded] = usePersistedSetting<number | null>(
    key,
    unset,
    options,
  );
  return [storedInteger(value, unset), setValue, loaded];
}

/** A row-id setting (a profile or snapshot id), null when unset, so `p.id === id`
 *  holds for either stored form. A saved value that isn't a positive int4 id
 *  reads as null too. */
export function useProfileIdSetting(
  key: string,
  options?: Write<number | null>,
): [number | null, (value: number | null) => void, boolean] {
  const [value, setValue, loaded] = usePersistedSetting<number | null>(
    key,
    null,
    options,
  );
  return [storedRowId(value, null), setValue, loaded];
}
