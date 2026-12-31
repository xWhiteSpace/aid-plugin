import { createContext, useContext, type ReactNode } from "react";
import { icons } from "../icons";

export type FlowCommand = "zoomIn" | "zoomOut" | "fitView" | "lock";

type ChartActions = {
  onTag: (label: string) => void;
  onDeleteEdge?: (id: string) => void;
  canEditEdges?: boolean;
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
