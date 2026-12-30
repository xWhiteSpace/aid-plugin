import dagre from "@dagrejs/dagre";
import { Position, type Edge, type Node } from "@xyflow/react";
import type { OrgEdge, OrgNode, VKind } from "../types";

export type RankDir = "TB" | "LR";

export type OrgNodeType = OrgNode["type"];

export type FlowOrgData = {
  label: string;
  orgType: OrgNodeType;
  kinds?: VKind[];
  kind?: VKind;
  issueNumber?: number | null;
  engineerId?: string | null;
  description?: string;
  direction: RankDir;
  workBadge?: string;
  workState?: string;
  name?: string;
  duty?: string;
  picture?: string;
  idNumber?: string;
  nodeClass?: string;
  source?: "plugin" | "hired";
  model?: string;
  working?: boolean;
  work?: Array<{ issueNumber: number; title: string }>;
  createdBy?: string;
  updatedAt?: string;
  skills?: string[];
  tools?: string[];
  instructionsOrg?: string;
  instructionsOrgCustom?: string;
  instructionsProj?: string;
  instructionsTeam?: string;
  instructionsExpertise?: string;
  stages?: string[];
};

export type FlowOrgNode = Node<FlowOrgData, OrgNodeType>;

const NODE_SIZE: Record<OrgNodeType, { width: number; height: number }> = {
  department: { width: 160, height: 44 },
  role: { width: 292, height: 214 },
  stage: { width: 228, height: 92 },
  artifact: { width: 210, height: 78 },
  deliverable: { width: 210, height: 78 },
};

export function nodeSize(type: OrgNodeType): { width: number; height: number } {
  return NODE_SIZE[type] ?? NODE_SIZE.role;
}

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

function chartType(node: OrgNode): OrgNodeType {
  if (node.type === "department" || node.type === "role" || node.type === "deliverable" || node.type === "stage" || node.type === "artifact") {
    return node.type;
  }
  return "role";
}

function flowNode(node: OrgNode, direction: RankDir, descriptions?: Record<string, string>): FlowOrgNode {
  const size = nodeSize(chartType(node));
  return {
    id: node.id,
    type: chartType(node),
    deletable: false,
    position: { x: node.x ?? 0, y: node.y ?? 0 },
    sourcePosition: direction === "TB" ? Position.Bottom : Position.Right,
    targetPosition: direction === "TB" ? Position.Top : Position.Left,
    style: { width: size.width, height: size.height },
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

function flowEdge(id: string, source: string, target: string): Edge {
  return {
    id,
    source,
    target,
    type: "smoothstep",
    reconnectable: true,
    style: { stroke: "rgba(168, 206, 255, 0.62)", strokeWidth: 1 },
  };
}

function edgeFor(node: OrgNode): Edge | null {
  if (!node.parentId) return null;
  return flowEdge(`${node.parentId}-${node.id}`, node.parentId, node.id);
}

export function visualOrgEdges(orgNodes: OrgNode[], typed?: OrgEdge[]): Edge[] {
  const fromParents = orgNodes.flatMap((node) => {
    const edge = edgeFor(node);
    return edge ? [edge] : [];
  });
  if (!typed?.length) return fromParents;
  const ids = new Set(orgNodes.map((node) => node.id));
  const seen = new Set<string>();
  const visual = typed.flatMap((edge) => {
    const reports = edge.relationship === "reports-to";
    const source = reports ? edge.target : edge.source;
    const target = reports ? edge.source : edge.target;
    if (!ids.has(source) || !ids.has(target)) return [];
    seen.add(`${source}->${target}`);
    return [flowEdge(edge.id, source, target)];
  });
  for (const edge of fromParents) {
    if (!seen.has(`${edge.source}->${edge.target}`)) visual.push(edge);
  }
  return visual;
}

export function typedEdgesFromNodes(nodes: OrgNode[]): OrgEdge[] {
  const edges: OrgEdge[] = [];
  for (const node of nodes) {
    if (!node.parentId) continue;
    if (node.type === "stage") {
      edges.push({
        id: `owns-stage:${node.parentId}:${node.id}`,
        source: node.parentId,
        target: node.id,
        relationship: "owns-stage",
      });
    } else if (node.type === "artifact" || node.type === "deliverable") {
      edges.push({
        id: `produces:${node.parentId}:${node.id}`,
        source: node.parentId,
        target: node.id,
        relationship: "produces",
      });
    } else {
      edges.push({
        id: `reports-to:${node.id}:${node.parentId}`,
        source: node.id,
        target: node.parentId,
        relationship: "reports-to",
      });
    }
  }
  return edges;
}

export function orgToFlow(
  orgNodes: OrgNode[],
  direction: RankDir = "TB",
  descriptions?: Record<string, string>,
  typedEdges?: OrgEdge[],
): { nodes: FlowOrgNode[]; edges: Edge[] } {
  const nodes = orgNodes.map((node) => flowNode(node, direction, descriptions));
  const edges = visualOrgEdges(orgNodes, typedEdges);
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
    const size = nodeSize((node.type as OrgNodeType) || "role");
    g.setNode(node.id, { width: size.width, height: size.height });
  }
  for (const edge of edges) g.setEdge(edge.source, edge.target);
  dagre.layout(g);
  const laid = nodes.map((node) => {
    const pos = g.node(node.id);
    const size = nodeSize((node.type as OrgNodeType) || "role");
    return {
      ...node,
      sourcePosition: direction === "TB" ? Position.Bottom : Position.Right,
      targetPosition: direction === "TB" ? Position.Top : Position.Left,
      data: { ...node.data, direction },
      position: { x: pos.x - size.width / 2, y: pos.y - size.height / 2 },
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
    const index = Math.max(0, siblings.findIndex((item) => item.id === node.id));
    const childSize = nodeSize(src?.type ?? "role");
    const parentSize = nodeSize(parent?.type ?? "role");
    const gap = 28;
    const position =
      direction === "TB"
        ? { x: parentPos.x + index * (childSize.width + gap), y: parentPos.y + parentSize.height + gap }
        : { x: parentPos.x + parentSize.width + gap, y: parentPos.y + index * (childSize.height + gap) };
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
  if (child.type === "artifact" && parent.type !== "role") return "Connect an artifact to a role.";
  if (child.type === "stage" && parent.type !== "role") return "Connect a stage to a role.";
  if (child.type === "role" && (parent.type === "deliverable" || parent.type === "artifact" || parent.type === "stage")) {
    return "Connect a role to a department or another role.";
  }
  if (child.type === "department" && parent.type !== "department") return "Connect a department to another department.";
  if (parent.type === "deliverable" || parent.type === "artifact" || parent.type === "stage") {
    return "Connect from a department or a role.";
  }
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
