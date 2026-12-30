import { MarkerType, type Edge } from "@xyflow/react";
import type { EdgeShape } from "./chartLocal";

export const IDLE_EDGE = { stroke: "rgba(168, 206, 255, 0.62)", strokeWidth: 1 };
export const FLOW_EDGE = { stroke: "#22c55e", strokeWidth: 2 };

export function relationshipLabel(edge: Edge): string {
  const data = edge.data as { relationship?: string } | undefined;
  if (typeof edge.label === "string" && edge.label) return edge.label;
  if (data?.relationship) return data.relationship;
  return "reports-to";
}

export function decorateChartEdges(
  edges: Edge[],
  picked: { kind: "node" | "edge"; id: string } | null,
  shape: EdgeShape = "bezier",
): Edge[] {
  return edges.map((edge) => {
    const hot =
      picked?.kind === "node"
        ? edge.source === picked.id || edge.target === picked.id
        : picked?.kind === "edge" && edge.id === picked.id;
    const label = relationshipLabel(edge);
    return {
      ...edge,
      type: "floating",
      animated: Boolean(hot),
      style: hot ? FLOW_EDGE : IDLE_EDGE,
      label,
      ariaLabel: `${label} from ${edge.source} to ${edge.target}`,
      markerEnd: { type: MarkerType.ArrowClosed, color: hot ? "#22c55e" : "rgba(168, 206, 255, 0.82)" },
      data: { ...(edge.data || {}), relationship: label, shape },
    };
  });
}
