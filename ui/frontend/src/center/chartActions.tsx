import { createContext, useContext, type ReactNode } from "react";
import { NodeToolbar, Position, useReactFlow } from "@xyflow/react";
import { icons } from "../icons";

export type FlowCommand = "zoomIn" | "zoomOut" | "fitView" | "lock";

type ChartActions = {
  onTag: (label: string) => void;
  onDeleteEdge?: (id: string) => void;
  canEditEdges?: boolean;
  onFitNode?: (id: string) => void;
  onEditNode?: (id: string) => void;
};

const ChartActionsContext = createContext<ChartActions>({ onTag: () => undefined });

export function ChartActionsProvider({ value, children }: { value: ChartActions; children: ReactNode }) {
  return <ChartActionsContext.Provider value={value}>{children}</ChartActionsContext.Provider>;
}

export function useChartActions(): ChartActions {
  return useContext(ChartActionsContext);
}

export function NodeTag({ label }: { label: string }) {
  const { onTag } = useChartActions();
  return (
    <button
      type="button"
      className="node-tag nodrag nopan"
      aria-label={`Tag ${label} to chat`}
      title="Tag to chat"
      onClick={(event) => {
        event.stopPropagation();
        onTag(label);
      }}
    >
      {icons.ai}
    </button>
  );
}

export function CardToolbar({
  id,
  label,
  selected,
  engineerId,
}: {
  id: string;
  label: string;
  selected?: boolean;
  engineerId?: string | null;
}) {
  const { onTag, onFitNode, onEditNode } = useChartActions();
  const flow = useReactFlow();
  return (
    <NodeToolbar nodeId={id} isVisible={Boolean(selected)} position={Position.Top}>
      <div className="chart-node-toolbar">
        <button type="button" onClick={() => onTag(label)}>
          Tag
        </button>
        <button
          type="button"
          onClick={() => {
            onFitNode?.(id);
            void flow.fitView({ nodes: [{ id }], padding: 0.4, duration: 220 });
          }}
        >
          Fit
        </button>
        {engineerId && onEditNode ? (
          <button type="button" onClick={() => onEditNode(engineerId)}>
            Edit
          </button>
        ) : null}
      </div>
    </NodeToolbar>
  );
}
