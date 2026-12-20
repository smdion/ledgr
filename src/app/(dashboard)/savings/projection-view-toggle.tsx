/** The Goals tab's switch between the projection's table and its chart. */

type ProjectionView = "table" | "chart";

export function ProjectionViewToggle({
  projectionView,
  setProjectionView,
}: {
  projectionView: ProjectionView;
  setProjectionView: (view: ProjectionView) => void;
}) {
  return (
    <div className="border-subtle flex overflow-hidden rounded border text-xs">
      <button
        onClick={() => setProjectionView("table")}
        className={`px-2.5 py-1 transition-colors ${
          projectionView === "table"
            ? "bg-surface-elevated text-primary"
            : "text-muted hover:text-primary"
        }`}
      >
        Table
      </button>
      <button
        onClick={() => setProjectionView("chart")}
        className={`px-2.5 py-1 transition-colors ${
          projectionView === "chart"
            ? "bg-surface-elevated text-primary"
            : "text-muted hover:text-primary"
        }`}
      >
        Chart
      </button>
    </div>
  );
}
