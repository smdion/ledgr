/** The Goals tab's switch between the projection's table and its chart. */
import { SegmentedControl } from "@/components/ui/segmented-control";

type ProjectionView = "table" | "chart";

export function ProjectionViewToggle({
  projectionView,
  setProjectionView,
}: {
  projectionView: ProjectionView;
  setProjectionView: (view: ProjectionView) => void;
}) {
  return (
    <SegmentedControl
      look="tray-md"
      ariaLabel="Table or chart"
      value={projectionView}
      onChange={setProjectionView}
      options={[
        { value: "table", label: "Table" },
        { value: "chart", label: "Chart" },
      ]}
    />
  );
}
