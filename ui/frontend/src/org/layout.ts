import dagre from "@dagrejs/dagre";
import { Position, type Edge, type Node } from "@xyflow/react";
import type { EdgeRelationship, OrgNode, VKind } from "../types";

const WIDTH = 160;
const HEIGHT = 56;
const DEPT_HEIGHT = 44;

export type RankDir = "TB" | "LR";

export type FlowOrgData = {
  label: string;
  orgType: OrgNode["type"];
  kinds?: VKind[];
  kind?: VKind;
  issueNumber?: number | null;
  engineerId?: string | null;
  description?: string;
  direction: RankDir;
  workBadge?: string;
  workState?: string;
  grouped?: boolean;
};

export type FlowOrgNode = Node<FlowOrgData, "department" | "role" | "deliverable" | "stage" | "artifact">;

export function hasPosition(node: OrgNode): boolean {
  return typeof node.x === "number" && Number.isFinite(node.x) && typeof node.y === "number" && Number.isFinite(node.y);
}

export function inferDirection(orgNodes: OrgNode[]): RankDir | null {
  const byId = new Map(orgNodes.map((node) => [node.id, node]));
  let dx = 0;
  let dy = 0;
  let count = 0;
  for (const node of orgNodes) {
    if (!node.parentId || !hasPosition(node)) continue;
    const parent = byId.get(node.parentId);
    if (!parent || !hasPosition(parent)) continue;
    dx += (node.x as number) - (parent.x as number);
    dy += (node.y as number) - (parent.y as number);
    count += 1;
  }
  if (!count) return null;
  return Math.abs(dx) > Math.abs(dy) ? "LR" : "TB";
}

function chartType(node: OrgNode): FlowOrgNode["type"] {
  if (
    node.type === "department" ||
    node.type === "role" ||
    node.type === "deliverable" ||
    node.type === "stage" ||
    node.type === "artifact"
  ) {
    return node.type;
  }
  return "role";
}

function nodeSize(type: FlowOrgNode["type"] | OrgNode["type"]): { width: number; height: number } {
  if (type === "department") return { width: WIDTH, height: DEPT_HEIGHT };
  if (type === "role") return { width: WIDTH, height: HEIGHT };
  return { width: WIDTH, height: HEIGHT };
}

function flowNode(node: OrgNode, direction: RankDir, descriptions?: Record<string, string>): FlowOrgNode {
  return {
    id: node.id,
    type: chartType(node),
    deletable: false,
    position: { x: node.x ?? 0, y: node.y ?? 0 },
    sourcePosition: direction === "TB" ? Position.Bottom : Position.Right,
    targetPosition: direction === "TB" ? Position.Top : Position.Left,
    data: {
      label: node.label,
      orgType: node.type,
      kinds: node.kinds,
      kind: node.kind,
      issueNumber: node.issueNumber,
      engineerId: node.engineerId,
      description: node.engineerId ? descriptions?.[node.engineerId] : undefined,
      direction,
    },
  };
}

export function relationshipFor(child: Pick<OrgNode, "type">): EdgeRelationship {
  if (child.type === "stage") return "owns-stage";
  if (child.type === "artifact" || child.type === "deliverable") return "produces";
  return "reports-to";
}

export function hierarchyEdge(parentId: string, child: Pick<OrgNode, "id" | "type">): Edge {
  const relationship = relationshipFor(child);
  return {
    id: `${parentId}-${child.id}`,
    source: parentId,
    target: child.id,
    type: "floating",
    reconnectable: true,
    label: relationship,
    data: { relationship },
    style: { stroke: "rgba(168, 206, 255, 0.62)", strokeWidth: 1 },
  };
}

function edgeFor(node: OrgNode): Edge | null {
  if (!node.parentId) return null;
  return hierarchyEdge(node.parentId, node);
}

export function collaboratesFlowEdges(
  orgEdges: { id: string; source: string; target: string; relationship: string }[] | undefined,
  nodeIds: ReadonlySet<string>,
): Edge[] {
  return (orgEdges || []).flatMap((edge) => {
    if (edge.relationship !== "collaborates") return [];
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) return [];
    return [{
      id: edge.id,
      source: edge.source,
      target: edge.target,
      type: "floating",
      reconnectable: true,
      label: "collaborates",
      data: { relationship: "collaborates" },
      style: { stroke: "rgba(168, 206, 255, 0.62)", strokeWidth: 1 },
    }];
  });
}

export function orgToFlow(
  orgNodes: OrgNode[],
  direction: RankDir = "TB",
  descriptions?: Record<string, string>,
): { nodes: FlowOrgNode[]; edges: Edge[] } {
  const nodes = orgNodes.map((node) => flowNode(node, direction, descriptions));
  const edges = orgNodes.flatMap((node) => {
    const edge = edgeFor(node);
    return edge ? [edge] : [];
  });
  return layoutGraph(nodes, edges, direction);
}

export function layoutGraph(
  nodes: FlowOrgNode[],
  edges: Edge[],
  direction: RankDir = "TB",
): { nodes: FlowOrgNode[]; edges: Edge[] } {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: direction, nodesep: 28, ranksep: 72, marginx: 24, marginy: 24 });
  for (const node of nodes) {
    const size = nodeSize(node.type);
    g.setNode(node.id, size);
  }
  for (const edge of edges) g.setEdge(edge.source, edge.target);
  dagre.layout(g);
  const laid = nodes.map((node) => {
    const pos = g.node(node.id);
    const height = nodeSize(node.type).height;
    return {
      ...node,
      sourcePosition: direction === "TB" ? Position.Bottom : Position.Right,
      targetPosition: direction === "TB" ? Position.Top : Position.Left,
      data: { ...node.data, direction },
      position: { x: pos.x - WIDTH / 2, y: pos.y - height / 2 },
    };
  });
  return { nodes: laid, edges };
}

export function mergePositions(
  laidOut: FlowOrgNode[],
  orgNodes: OrgNode[],
  direction: RankDir,
  remembered: ReadonlyMap<string, { x: number; y: number }>,
  keep: boolean,
): FlowOrgNode[] {
  if (!keep) return laidOut;
  const byId = new Map(orgNodes.map((node) => [node.id, node]));
  return laidOut.map((node) => {
    const rememberedPos = remembered.get(node.id);
    if (rememberedPos) return { ...node, position: rememberedPos };
    const src = byId.get(node.id);
    if (src && hasPosition(src)) return { ...node, position: { x: src.x as number, y: src.y as number } };
    const parentId = src?.parentId;
    const parent = parentId ? byId.get(parentId) : undefined;
    const parentPos = parentId
      ? remembered.get(parentId) ??
        (parent && hasPosition(parent) ? { x: parent.x as number, y: parent.y as number } : undefined)
      : undefined;
    if (!parentPos) return node;
    const siblings = orgNodes.filter((item) => item.parentId === parentId);
    const offset = Math.max(0, siblings.findIndex((item) => item.id === node.id)) * 28;
    const position =
      direction === "TB"
        ? { x: parentPos.x + offset, y: parentPos.y + 110 }
        : { x: parentPos.x + 200, y: parentPos.y + offset };
    return { ...node, position };
  });
}

export function connectionError(nodes: OrgNode[], parentId: string, childId: string): string | null {
  if (!parentId || !childId) return "Choose two nodes.";
  if (parentId === childId) return "A node cannot connect to itself.";
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const parent = byId.get(parentId);
  const child = byId.get(childId);
  if (!parent || !child) return "That node is not on the chart.";
  const seen = new Set<string>();
  let cursor: string | null | undefined = parentId;
  while (cursor) {
    if (cursor === childId) return "That connection would make a loop.";
    if (seen.has(cursor)) break;
    seen.add(cursor);
    cursor = byId.get(cursor)?.parentId ?? null;
  }
  if (child.type === "deliverable" && parent.type !== "role") return "Connect a deliverable to a role.";
  if ((child.type === "stage" || child.type === "artifact") && parent.type !== "role") {
    return "Connect a stage or artifact to a role.";
  }
  if (child.type === "role" && (parent.type === "deliverable" || parent.type === "stage" || parent.type === "artifact")) {
    return "Connect a role to a department or another role.";
  }
  if (child.type === "department" && parent.type !== "department") return "Connect a department to another department.";
  return null;
}

export function applyParent(nodes: OrgNode[], parentId: string, childId: string): OrgNode[] {
  return nodes.map((node) => (node.id === childId ? { ...node, parentId } : node));
}

export function clearParents(nodes: OrgNode[], childIds: Iterable<string>): OrgNode[] {
  const drop = new Set(childIds);
  return nodes.map((node) => (drop.has(node.id) ? { ...node, parentId: null } : node));
}

export function stampPositions(
  nodes: OrgNode[],
  positions: ReadonlyMap<string, { x: number; y: number }>,
): OrgNode[] {
  return nodes.map((node) => {
    const pos = positions.get(node.id);
    return pos ? { ...node, x: pos.x, y: pos.y } : node;
  });
}
