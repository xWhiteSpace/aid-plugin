import dagre from "@dagrejs/dagre";
import type { Edge, Node } from "@xyflow/react";
import type { OrgNode, VKind } from "../types";

const WIDTH = 160;
const HEIGHT = 56;
const DEPT_HEIGHT = 44;

export type FlowOrgNode = Node<{
  label: string;
  orgType: OrgNode["type"];
  kinds?: VKind[];
  kind?: VKind;
  issueNumber?: number | null;
  engineerId?: string | null;
}>;

export function orgToFlow(orgNodes: OrgNode[]): { nodes: FlowOrgNode[]; edges: Edge[] } {
  const nodes: FlowOrgNode[] = orgNodes.map((n) => ({
    id: n.id,
    type: n.type,
    position: { x: 0, y: 0 },
    data: {
      label: n.label,
      orgType: n.type,
      kinds: n.kinds,
      kind: n.kind,
      issueNumber: n.issueNumber,
      engineerId: n.engineerId,
    },
  }));
  const edges: Edge[] = orgNodes
    .filter((n) => n.parentId)
    .map((n) => ({
      id: `${n.parentId}-${n.id}`,
      source: n.parentId as string,
      target: n.id,
    }));
  return layoutGraph(nodes, edges);
}

export function layoutGraph(nodes: FlowOrgNode[], edges: Edge[]): { nodes: FlowOrgNode[]; edges: Edge[] } {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: "LR", nodesep: 20, ranksep: 48, marginx: 16, marginy: 16 });
  for (const node of nodes) {
    g.setNode(node.id, {
      width: WIDTH,
      height: node.type === "department" ? DEPT_HEIGHT : HEIGHT,
    });
  }
  for (const edge of edges) {
    g.setEdge(edge.source, edge.target);
  }
  dagre.layout(g);
  const laid = nodes.map((node) => {
    const pos = g.node(node.id);
    const height = node.type === "department" ? DEPT_HEIGHT : HEIGHT;
    return {
      ...node,
      position: { x: pos.x - WIDTH / 2, y: pos.y - height / 2 },
    };
  });
  return { nodes: laid, edges };
}
