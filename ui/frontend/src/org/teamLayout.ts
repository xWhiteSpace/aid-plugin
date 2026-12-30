import dagre from "@dagrejs/dagre";
import { Position, type Edge, type Node } from "@xyflow/react";
import type { Engineer, Issue, OrgEdge, OrgNode, VKind } from "../types";
import { hasPosition } from "./layout";
import { AGENT_H, AGENT_W, ROOT_H, ROOT_W, type AgentNodeData } from "./povLayout";
import { liveWorkFromIssues, stagesForAgent, workForAgent, type LiveWork } from "./stages";

export const DEPT_W = 200;
export const DEPT_H = 44;
export const COLS = 3;
export const GAP_X = 32;
export const GAP_Y = 32;
export const AGENT_GAP = 24;
export const COL_W = AGENT_W + GAP_X;
export const AID_ROLE_ID = "org-aid";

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

export type RosterAgentData = AgentNodeData & {
  orgId: string;
  hired: boolean;
};

export type RosterDeptData = {
  label: string;
};

export type RosterFlowNode = Node<RosterAgentData | RosterDeptData | { label: string }>;

export function roleIdForEngineer(engineerId: string): string {
  return engineerId === "aid" ? AID_ROLE_ID : `role-${engineerId}`;
}

export function isRosterNode(node: OrgNode): boolean {
  return node.type === "role" || node.type === "department";
}

export function rosterNodes(org: OrgNode[]): OrgNode[] {
  return org.filter(isRosterNode);
}

function aidManagerId(nodes: OrgNode[]): string {
  if (nodes.some((node) => node.id === AID_ROLE_ID)) return AID_ROLE_ID;
  const root = nodes.find((node) => isRosterNode(node) && !node.parentId);
  return root?.id || AID_ROLE_ID;
}

function engineerForRole(node: OrgNode, engineers: Map<string, Engineer>): Engineer | undefined {
  if (node.engineerId) return engineers.get(node.engineerId);
  if (node.id === AID_ROLE_ID) return engineers.get("aid");
  return undefined;
}

/** Keep the saved tree, drop hired roles whose engineer is gone, and add missing people under A.I.D. */
export function mergeTeamOrg(
  org: OrgNode[],
  engineers: Engineer[],
  managerId?: string | null,
): OrgNode[] {
  const byEngineer = new Map(engineers.map((row) => [row.id, row]));
  const seen = new Set<string>();
  const drop = new Set<string>();
  const nodes: OrgNode[] = [];

  for (const node of org) {
    if (node.type === "role" && node.engineerId) {
      const eng = byEngineer.get(node.engineerId);
      if (!eng && engineers.length && node.engineerId !== "aid") {
        drop.add(node.id);
        continue;
      }
      seen.add(node.engineerId);
      nodes.push({
        ...node,
        label: eng?.name || node.label,
        kinds: eng?.kinds || node.kinds || [],
      });
      continue;
    }
    nodes.push({ ...node });
  }

  if (drop.size) {
    const parentOf = new Map(org.map((node) => [node.id, node.parentId ?? null]));
    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i];
      if (!node.parentId || !drop.has(node.parentId)) continue;
      let parent = parentOf.get(node.parentId) ?? null;
      while (parent && drop.has(parent)) parent = parentOf.get(parent) ?? null;
      nodes[i] = { ...node, parentId: parent };
    }
  }

  const missing = engineers.filter((row) => !seen.has(row.id));
  if (!missing.length) return nodes;

  if (!nodes.some((node) => node.id === AID_ROLE_ID)) {
    nodes.unshift({ id: AID_ROLE_ID, type: "role", label: "A.I.D", engineerId: "aid" });
  }
  const manager = managerId && nodes.some((node) => node.id === managerId) ? managerId : aidManagerId(nodes);
  for (const row of missing) {
    const id = roleIdForEngineer(row.id);
    if (nodes.some((node) => node.id === id)) continue;
    nodes.push({
      id,
      type: "role",
      label: row.name,
      engineerId: row.id,
      parentId: row.id === "aid" ? null : manager,
      kinds: row.kinds || [],
    });
    seen.add(row.id);
  }
  return nodes;
}

export function orgSignature(nodes: OrgNode[]): string {
  return nodes
    .map((node) =>
      [
        node.id,
        node.parentId ?? "",
        node.type,
        node.label,
        node.engineerId ?? "",
        Math.round(node.x ?? 0),
        Math.round(node.y ?? 0),
      ].join(":"),
    )
    .join("|");
}

export function rosterChanged(before: OrgNode[], after: OrgNode[]): boolean {
  return orgSignature(before) !== orgSignature(after);
}

export function edgesFromOrg(nodes: OrgNode[]): OrgEdge[] {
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
      continue;
    }
    if (node.type === "artifact" || node.type === "deliverable") {
      edges.push({
        id: `produces:${node.parentId}:${node.id}`,
        source: node.parentId,
        target: node.id,
        relationship: "produces",
      });
      continue;
    }
    edges.push({
      id: `reports-to:${node.id}:${node.parentId}`,
      source: node.id,
      target: node.parentId,
      relationship: "reports-to",
    });
  }
  return edges;
}

export function rosterParentId(nodes: OrgNode[], node: OrgNode): string | null {
  const byId = new Map(nodes.map((item) => [item.id, item]));
  let cursor = node.parentId ?? null;
  const seen = new Set<string>();
  while (cursor) {
    if (seen.has(cursor)) return null;
    seen.add(cursor);
    const parent = byId.get(cursor);
    if (!parent) return null;
    if (isRosterNode(parent)) return parent.id;
    cursor = parent.parentId ?? null;
  }
  return null;
}

function agentCardData(engineer: Engineer | undefined, node: OrgNode, work: LiveWork[]): RosterAgentData {
  const fallback: Engineer = engineer || {
    id: node.engineerId || node.id,
    name: node.label,
    description: "",
    instructions: "",
    kinds: node.kinds || [],
    source: "plugin",
  };
  const mine = workForAgent(fallback, work);
  return {
    orgId: node.id,
    engineerId: fallback.id,
    name: fallback.name || node.label,
    duty: fallback.description,
    kinds: fallback.kinds,
    stages: stagesForAgent(fallback.id),
    source: fallback.source,
    work: mine,
    working: mine.length > 0,
    nodeClass: "AI Agent",
    idNumber: fallback.idNumber || fallback.id,
    picture: fallback.picture || "",
    createdBy: fallback.createdBy || (fallback.source === "hired" ? "person" : "A.I.D plugin"),
    updatedAt: fallback.updatedAt || "",
    skills: fallback.skills?.length ? fallback.skills : fallback.description ? [fallback.description] : [],
    tools: fallback.tools || [],
    model: fallback.model || "inherit-parent",
    instructionsOrg: fallback.instructionsOrg || "",
    instructionsOrgCustom: fallback.instructionsOrgCustom || "",
    instructionsProj: fallback.instructionsProj || "",
    instructionsTeam: fallback.instructionsTeam || "",
    instructionsExpertise: fallback.instructionsExpertise || fallback.instructions || "",
    hired: fallback.source === "hired",
  };
}

function rosterSize(node: OrgNode): { width: number; height: number } {
  if (node.type === "department") {
    return node.id === AID_ROLE_ID ? { width: ROOT_W, height: ROOT_H } : { width: DEPT_W, height: DEPT_H };
  }
  return { width: AGENT_W, height: AGENT_H };
}

function rosterFlowType(node: OrgNode): string {
  if (node.type === "department") return node.id === AID_ROLE_ID || !node.parentId ? "teamRoot" : "teamDept";
  return "teamAgent";
}

function layoutRoster(nodes: OrgNode[]): Map<string, { x: number; y: number }> {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: "TB", nodesep: 36, ranksep: 88, marginx: 24, marginy: 24 });
  for (const node of nodes) {
    const size = rosterSize(node);
    g.setNode(node.id, size);
  }
  for (const node of nodes) {
    const parentId = rosterParentId(nodes, node);
    if (parentId) g.setEdge(parentId, node.id);
  }
  dagre.layout(g);
  const positions = new Map<string, { x: number; y: number }>();
  for (const node of nodes) {
    const pos = g.node(node.id);
    const size = rosterSize(node);
    positions.set(node.id, { x: pos.x - size.width / 2, y: pos.y - size.height / 2 });
  }
  return positions;
}

function placeMissing(
  node: OrgNode,
  laid: Map<string, { x: number; y: number }>,
  remembered: ReadonlyMap<string, { x: number; y: number }>,
  org: OrgNode[],
): { x: number; y: number } {
  const saved = remembered.get(node.id);
  if (saved) return saved;
  if (hasPosition(node)) return { x: node.x as number, y: node.y as number };
  const parentId = rosterParentId(org, node);
  const parent = parentId ? org.find((item) => item.id === parentId) : undefined;
  const parentPos = parentId
    ? remembered.get(parentId) ??
      laid.get(parentId) ??
      (parent && hasPosition(parent) ? { x: parent.x as number, y: parent.y as number } : undefined)
    : undefined;
  if (parentPos) {
    const siblings = org.filter((item) => isRosterNode(item) && rosterParentId(org, item) === parentId);
    const offset = Math.max(0, siblings.findIndex((item) => item.id === node.id)) * 36;
    return { x: parentPos.x + offset, y: parentPos.y + AGENT_H + 48 };
  }
  return laid.get(node.id) ?? { x: 24, y: 24 };
}

export function teamRosterToFlow(
  org: OrgNode[],
  engineers: Engineer[],
  issues: Issue[] = [],
  remembered: ReadonlyMap<string, { x: number; y: number }> = new Map(),
): { nodes: RosterFlowNode[]; edges: Edge[]; org: OrgNode[] } {
  const merged = mergeTeamOrg(org, engineers);
  const visible = rosterNodes(merged);
  const engineersById = new Map(engineers.map((row) => [row.id, row]));
  const work = liveWorkFromIssues(issues);
  const laid = layoutRoster(visible);
  const keepSaved = visible.some((node) => hasPosition(node) || remembered.has(node.id));

  const nodes: RosterFlowNode[] = visible.map((node) => {
    const size = rosterSize(node);
    const position = keepSaved ? placeMissing(node, laid, remembered, merged) : laid.get(node.id) ?? { x: 24, y: 24 };
    if (node.type === "department") {
      return {
        id: node.id,
        type: rosterFlowType(node),
        position,
        data: { label: node.label || "A.I.D" },
        style: { width: size.width, height: size.height },
        sourcePosition: Position.Bottom,
        targetPosition: Position.Top,
      };
    }
    const engineer = engineerForRole(node, engineersById);
    return {
      id: node.id,
      type: "teamAgent",
      position,
      data: agentCardData(engineer, node, work),
      style: { width: size.width, height: size.height },
      sourcePosition: Position.Bottom,
      targetPosition: Position.Top,
    };
  });

  const visibleIds = new Set(visible.map((node) => node.id));
  const edges: Edge[] = [];
  for (const node of visible) {
    const parentId = rosterParentId(merged, node);
    if (!parentId || !visibleIds.has(parentId)) continue;
    const engineer = node.engineerId ? engineersById.get(node.engineerId) : undefined;
    const hot = engineer ? workForAgent(engineer, work).length > 0 : false;
    edges.push({
      id: `${parentId}-${node.id}`,
      source: parentId,
      target: node.id,
      type: "smoothstep",
      reconnectable: true,
      animated: hot,
      style: hot ? { stroke: "#00e5ff", strokeWidth: 2 } : { stroke: "rgba(168, 206, 255, 0.62)", strokeWidth: 1 },
    });
  }

  return { nodes, edges, org: merged };
}

export function stampRosterPositions(
  org: OrgNode[],
  positions: ReadonlyMap<string, { x: number; y: number }>,
): OrgNode[] {
  return org.map((node) => {
    if (!isRosterNode(node)) return node;
    const pos = positions.get(node.id);
    return pos ? { ...node, x: pos.x, y: pos.y } : node;
  });
}

export function teamToFlow(
  org: OrgNode[],
  engineers: Engineer[],
): { nodes: TeamFlowNode[]; edges: Edge[] } {
  const merged = mergeTeamOrg(org, engineers);
  const engineersById = new Map(engineers.map((row) => [row.id, row]));
  const root = merged.find((n) => !n.parentId) || merged.find((n) => n.id === AID_ROLE_ID);
  const depts = merged.filter((n) => n.type === "department" && n.id !== root?.id);
  const roles = merged.filter((n) => n.type === "role" && n.id !== root?.id);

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
  const cols = Math.min(COLS, Math.max(1, clusters.length || 1));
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

export function nodeBox(node: TeamFlowNode): { x: number; y: number; w: number; h: number } {
  const w =
    node.type === "teamAgent" ? AGENT_W : node.type === "teamDept" ? DEPT_W : ROOT_W;
  const h =
    node.type === "teamAgent" ? AGENT_H : node.type === "teamDept" ? DEPT_H : ROOT_H;
  return { x: node.position.x, y: node.position.y, w, h };
}

export function boxesOverlap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
  gap = 8,
): boolean {
  return a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y;
}
