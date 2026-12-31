import type {
  AssetClassOverride,
  SimulationInputs,
} from "./mc-simulation-types";
import { TextAction } from "@/components/ui/text-action";
import { AssetClassTable } from "./mc-asset-classes";
import { ClassFiguresAbout } from "./class-figures-about";
import type { Dispatch, SetStateAction } from "react";

export type AssetClassSectionProps = {
  applyEdits: () => void;
  assetClassOverrides: AssetClassOverride[] | undefined;
  cancelEditing: () => void;
  draftReturns: Record<number, string>;
  draftVols: Record<number, string>;
  editing: boolean;
  hasOverrides: boolean | undefined;
  inputs: SimulationInputs;
  onAssetClassOverridesChange:
    ((changes: AssetClassOverride[] | null) => void) | undefined;
  resetOverrides: () => void;
  setDraftReturns: Dispatch<SetStateAction<Record<number, string>>>;
  setDraftVols: Dispatch<SetStateAction<Record<number, string>>>;
  startEditing: () => void;
};

export function AssetClassSection({
  applyEdits,
  assetClassOverrides,
  cancelEditing,
  draftReturns,
  draftVols,
  editing,
  hasOverrides,
  inputs,
  onAssetClassOverridesChange,
  resetOverrides,
  setDraftReturns,
  setDraftVols,
  startEditing,
}: AssetClassSectionProps) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <div className="text-label text-muted font-medium">
          Asset Classes (Compounded Return / Swing)
        </div>
        {onAssetClassOverridesChange && !editing && (
          <div className="flex gap-1.5">
            {hasOverrides && (
              <TextAction tone="muted" onClick={resetOverrides}>
                Reset
              </TextAction>
            )}
            <TextAction tone="link" onClick={startEditing}>
              Edit
            </TextAction>
          </div>
        )}
        {editing && (
          <div className="flex gap-1.5">
            <TextAction tone="muted" onClick={cancelEditing}>
              Cancel
            </TextAction>
            <TextAction tone="link" onClick={applyEdits}>
              Apply
            </TextAction>
          </div>
        )}
      </div>
      <AssetClassTable
        assetClassOverrides={assetClassOverrides}
        draftReturns={draftReturns}
        draftVols={draftVols}
        editing={editing}
        inputs={inputs}
        setDraftReturns={setDraftReturns}
        setDraftVols={setDraftVols}
      />
      <ClassFiguresAbout figures={inputs.classFigures} />
    </div>
  );
}
