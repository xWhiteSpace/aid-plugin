import type { Edge, Node } from "@xyflow/react";
import type { Engineer, OrgNode, VKind } from "../types";

export const AGENT_W = 240;
export const AGENT_H = 168;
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
