import dagre from "@dagrejs/dagre";
import type { Edge, Node } from "@xyflow/react";
import type { Engineer, OrgNode, VKind } from "../types";

export const AGENT_W = 240;
export const AGENT_H = 88;
export const DEPT_W = 200;
export const DEPT_H = 44;
export const ROOT_W = 160;
export const ROOT_H = 44;
export const COLS = 3;
export const GAP_X = 32;
export const GAP_Y = 32;
export const AGENT_GAP = 24;
export const COL_W = AGENT_W + GAP_X;

export type TeamAgentData = {
  engineerId: string;
  name: string;
  role: string;
  department: string;
  kinds: VKind[];
  source: Engineer["source"];
  hired: boolean;
};

export type TeamDeptData = {
  label: string;
};

export type TeamFlowNode = Node<TeamAgentData | TeamDeptData | { label: string }>;

export function mergeSavedOrg(org: OrgNode[], engineers: Engineer[]): OrgNode[] {
  const byEngineer = new Map(engineers.map((row) => [row.id, row]));
  const seen = new Set<string>();
  const nodes: OrgNode[] = org.map((node) => {
    if (node.type === "role" && node.engineerId) {
      seen.add(node.engineerId);
      const eng = byEngineer.get(node.engineerId);
      return {
        ...node,
        label: eng?.name || node.label,
        kinds: eng?.kinds || node.kinds || [],
      };
    }
    return { ...node };
  });
  const rootId = nodes.find((node) => node.id === "org-aid")?.id || nodes.find((node) => !node.parentId)?.id || "org-aid";
  if (!nodes.some((node) => node.id === rootId)) {
    nodes.unshift({ id: rootId, type: "role", label: "A.I.D", engineerId: "aid", parentId: null });
  }
  for (const row of engineers) {
    if (seen.has(row.id) || row.id === "aid") continue;
    nodes.push({
      id: row.id === "aid" ? "org-aid" : `role-${row.id}`,
      type: "role",
      label: row.name,
      engineerId: row.id,
      parentId: rootId,
      kinds: row.kinds || [],
    });
  }
  return nodes;
}

export function teamRosterOrg(org: OrgNode[], engineers: Engineer[]): OrgNode[] {
  const merged = mergeSavedOrg(org, engineers);
  const visible = merged.filter((node) => node.type === "role" || node.type === "department");
  const ids = new Set(visible.map((node) => node.id));
  const rootId = visible.find((node) => node.id === "org-aid")?.id || visible.find((node) => !node.parentId)?.id || null;
  return visible.map((node) => {
    if (!node.parentId || ids.has(node.parentId)) return node;
    return { ...node, parentId: rootId && rootId !== node.id ? rootId : null };
  });
}

const CARD_W = 292;
const CARD_H = 214;
const CARD_GAP_X = 28;
const CARD_GAP_Y = 36;
const CARD_COLS = 3;

function hasSavedPosition(node: OrgNode): boolean {
  return typeof node.x === "number" && Number.isFinite(node.x) && typeof node.y === "number" && Number.isFinite(node.y);
}

export function rosterToFlow(
  org: OrgNode[],
  engineers: Engineer[],
  remembered: ReadonlyMap<string, { x: number; y: number }> = new Map(),
): { nodes: TeamFlowNode[]; edges: Edge[]; roster: OrgNode[] } {
  const roster = teamRosterOrg(org, engineers);
  const engineersById = new Map(engineers.map((row) => [row.id, row]));
  const root = roster.find((node) => !node.parentId) || roster.find((node) => node.id === "org-aid");
  const rest = roster.filter((node) => node.id !== root?.id);
  const width = CARD_COLS * CARD_W + (CARD_COLS - 1) * CARD_GAP_X;
  const nodes: TeamFlowNode[] = [];

  const place = (node: OrgNode, fallback: { x: number; y: number }): { x: number; y: number } => {
    const kept = remembered.get(node.id);
    if (kept) return kept;
    if (hasSavedPosition(node)) return { x: node.x as number, y: node.y as number };
    return fallback;
  };

  if (root) {
    nodes.push({
      id: root.id,
      type: root.engineerId ? "teamAgent" : "teamRoot",
      position: place(root, { x: Math.max(0, (width - (root.engineerId ? CARD_W : ROOT_W)) / 2), y: 0 }),
      data: root.engineerId
        ? {
            engineerId: root.engineerId,
            name: engineersById.get(root.engineerId)?.name || root.label,
            role: root.engineerId,
            department: "A.I.D",
            kinds: (engineersById.get(root.engineerId)?.kinds || root.kinds || []) as VKind[],
            source: engineersById.get(root.engineerId)?.source || "plugin",
            hired: engineersById.get(root.engineerId)?.source === "hired",
          }
        : { label: root.label || "A.I.D" },
      style: root.engineerId ? { width: CARD_W, height: CARD_H } : { width: ROOT_W, height: ROOT_H },
    });
  }

  rest.forEach((node, index) => {
    const col = index % CARD_COLS;
    const row = Math.floor(index / CARD_COLS);
    const fallback = {
      x: col * (CARD_W + CARD_GAP_X),
      y: (root ? CARD_H + CARD_GAP_Y : 0) + row * (CARD_H + CARD_GAP_Y),
    };
    const eng = node.engineerId ? engineersById.get(node.engineerId) : undefined;
    if (node.type === "department") {
      nodes.push({
        id: node.id,
        type: "teamDept",
        position: place(node, fallback),
        data: { label: node.label },
        style: { width: DEPT_W, height: DEPT_H },
      });
      return;
    }
    nodes.push({
      id: node.id,
      type: "teamAgent",
      position: place(node, fallback),
      data: {
        engineerId: eng?.id || node.engineerId || "",
        name: eng?.name || node.label,
        role: eng?.id || node.engineerId || node.label,
        department: roster.find((item) => item.id === node.parentId)?.label || "A.I.D",
        kinds: (eng?.kinds || node.kinds || []) as VKind[],
        source: eng?.source || "plugin",
        hired: eng?.source === "hired",
      },
      style: { width: CARD_W, height: CARD_H },
    });
  });

  const edges: Edge[] = roster.flatMap((node) => {
    if (!node.parentId) return [];
    return [{
      id: `${node.parentId}-${node.id}`,
      source: node.parentId,
      target: node.id,
      type: "floating",
      reconnectable: true,
      label: "reports-to",
      data: { relationship: "reports-to" },
      style: { stroke: "rgba(168, 206, 255, 0.62)", strokeWidth: 1 },
    }];
  });

  return { nodes, edges, roster };
}

export function mergeTeamOrg(org: OrgNode[], engineers: Engineer[]): OrgNode[] {
  const byEngineer = new Map(engineers.map((row) => [row.id, row]));
  const seen = new Set<string>();
  const nodes: OrgNode[] = org
    .filter((n) => n.type !== "deliverable")
    .map((n) => {
      if (n.type === "role" && n.engineerId) {
        seen.add(n.engineerId);
        const eng = byEngineer.get(n.engineerId);
        return {
          ...n,
          label: eng?.name || n.label,
          kinds: eng?.kinds || n.kinds || [],
        };
      }
      return { ...n };
    });
  const missing = engineers.filter((row) => !seen.has(row.id));
  if (!missing.length) return nodes;
  if (!nodes.some((n) => n.id === "org-aid")) {
    nodes.unshift({ id: "org-aid", type: "department", label: "A.I.D" });
  }
  if (!nodes.some((n) => n.id === "dept-hired")) {
    nodes.push({ id: "dept-hired", type: "department", label: "Hired", parentId: "org-aid" });
  }
  for (const row of missing) {
    nodes.push({
      id: `role-${row.id}`,
      type: "role",
      label: row.name,
      engineerId: row.id,
      parentId: "dept-hired",
      kinds: row.kinds || [],
    });
  }
  return nodes;
}

export function teamToFlow(
  org: OrgNode[],
  engineers: Engineer[],
): { nodes: TeamFlowNode[]; edges: Edge[] } {
  const merged = mergeTeamOrg(org, engineers);
  const engineersById = new Map(engineers.map((row) => [row.id, row]));
  const root = merged.find((n) => !n.parentId) || merged.find((n) => n.id === "org-aid");
  const depts = merged.filter((n) => n.type === "department" && n.id !== root?.id);
  const roles = merged.filter((n) => n.type === "role");

  const clusters = depts.map((dept) => ({
    dept,
    agents: roles.filter((role) => role.parentId === dept.id),
  }));
  const orphanRoles = roles.filter((role) => !depts.some((d) => d.id === role.parentId));
  if (orphanRoles.length) {
    clusters.push({
      dept: { id: "dept-unassigned", type: "department", label: "Unassigned", parentId: root?.id },
      agents: orphanRoles,
    });
  }

  const nodes: TeamFlowNode[] = [];
  const edges: Edge[] = [];
  const cols = Math.min(COLS, Math.max(1, clusters.length));
  const totalWidth = cols * AGENT_W + (cols - 1) * GAP_X;

  if (root) {
    nodes.push({
      id: root.id,
      type: "teamRoot",
      position: { x: Math.max(0, (totalWidth - ROOT_W) / 2), y: 0 },
      data: { label: root.label || "A.I.D" },
      style: { width: ROOT_W, height: ROOT_H },
    });
  }

  let rowY = ROOT_H + GAP_Y;
  for (let start = 0; start < clusters.length; start += COLS) {
    const row = clusters.slice(start, start + COLS);
    const maxAgents = Math.max(0, ...row.map((cluster) => cluster.agents.length));
    row.forEach((cluster, col) => {
      const ax = col * COL_W;
      const dx = ax + (AGENT_W - DEPT_W) / 2;
      nodes.push({
        id: cluster.dept.id,
        type: "teamDept",
        position: { x: dx, y: rowY },
        data: { label: cluster.dept.label },
        style: { width: DEPT_W, height: DEPT_H },
      });
      if (root) {
        edges.push({ id: `${root.id}-${cluster.dept.id}`, source: root.id, target: cluster.dept.id });
      }
      cluster.agents.forEach((agent, index) => {
        const eng = agent.engineerId ? engineersById.get(agent.engineerId) : undefined;
        nodes.push({
          id: agent.id,
          type: "teamAgent",
          position: { x: ax, y: rowY + DEPT_H + AGENT_GAP + index * (AGENT_H + AGENT_GAP) },
          data: {
            engineerId: eng?.id || agent.engineerId || "",
            name: eng?.name || agent.label,
            role: eng?.id || agent.engineerId || agent.label,
            department: cluster.dept.label,
            kinds: (eng?.kinds || agent.kinds || []) as VKind[],
            source: eng?.source || "plugin",
            hired: eng?.source === "hired",
          },
          style: { width: AGENT_W, height: AGENT_H },
        });
        edges.push({ id: `${cluster.dept.id}-${agent.id}`, source: cluster.dept.id, target: agent.id });
      });
    });
    rowY += DEPT_H + AGENT_GAP + maxAgents * (AGENT_H + AGENT_GAP) + GAP_Y;
  }

  return { nodes, edges };
}

export function layoutTeamGraph(
  nodes: TeamFlowNode[],
  edges: Edge[],
): { nodes: TeamFlowNode[]; edges: Edge[] } {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: "TB", nodesep: 36, ranksep: 80, marginx: 24, marginy: 24 });
  for (const node of nodes) {
    const box = nodeBox(node);
    g.setNode(node.id, { width: box.w, height: box.h });
  }
  for (const edge of edges) g.setEdge(edge.source, edge.target);
  dagre.layout(g);
  return {
    nodes: nodes.map((node) => {
      const pos = g.node(node.id);
      const box = nodeBox(node);
      return { ...node, position: { x: pos.x - box.w / 2, y: pos.y - box.h / 2 } };
    }),
    edges,
  };
}

export function nodeBox(node: TeamFlowNode): { x: number; y: number; w: number; h: number } {
  const styleW = typeof node.style?.width === "number" ? node.style.width : 0;
  const styleH = typeof node.style?.height === "number" ? node.style.height : 0;
  const w =
    styleW || (node.type === "teamAgent" ? AGENT_W : node.type === "teamDept" ? DEPT_W : ROOT_W);
  const h =
    styleH || (node.type === "teamAgent" ? AGENT_H : node.type === "teamDept" ? DEPT_H : ROOT_H);
  return { x: node.position.x, y: node.position.y, w, h };
}

export function boxesOverlap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
  gap = 8,
): boolean {
  return a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y;
}
