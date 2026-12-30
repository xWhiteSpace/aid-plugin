import { WorkspaceChart } from "./WorkspaceChart";
import {
  WORKSPACE_VIEW_IDS,
  WORKSPACE_VIEW_TITLES,
  type WorkspaceViewId,
} from "../workspace/views";
import type { WorkspaceGraph, WorkspaceNode } from "../types";

type Props = {
  view: WorkspaceViewId;
  graphs: Record<string, WorkspaceGraph>;
  saving?: boolean;
  onView: (view: WorkspaceViewId) => void;
  onMove: (view: WorkspaceViewId, nodes: WorkspaceNode[]) => Promise<void>;
};

const EMPTY: WorkspaceGraph = { view: "digital-twin", nodes: [], edges: [] };

export function DevWorkspace({ view, graphs, saving, onView, onMove }: Props) {
  const graph = graphs[view] || { ...EMPTY, view };
  return (
    <div className="dev-workspace">
      <div className="workspace-switch" role="tablist" aria-label="Development workspace views">
        {WORKSPACE_VIEW_IDS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`workspace-view-${id}`}
            aria-selected={view === id}
            aria-controls="workspace-chart"
            onClick={() => onView(id)}
          >
            {WORKSPACE_VIEW_TITLES[id]}
          </button>
        ))}
      </div>
      <div id="workspace-chart" role="tabpanel" aria-labelledby={`workspace-view-${view}`}>
        <WorkspaceChart
          graph={graph}
          saving={saving}
          onMove={(nodes) => onMove(view, nodes)}
        />
      </div>
    </div>
  );
}
