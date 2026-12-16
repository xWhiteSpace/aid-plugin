import type { Edge, Node } from "@xyflow/react";
import type { Engineer, OrgNode, VKind } from "../types";

export const AGENT_W = 240;
export const AGENT_H = 112;
export const DEPT_W = 200;
export const DEPT_H = 44;
export const ROOT_W = 160;
export const ROOT_H = 44;
export const COLS = 3;
export const GAP_X = 32;
export const GAP_Y = 24;
export const AGENT_GAP = 16;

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

  const colHeights: number[] = Array(COLS).fill(0);
  const nodes: TeamFlowNode[] = [];
  const edges: Edge[] = [];

  if (root) {
    const totalWidth = COLS * DEPT_W + (COLS - 1) * GAP_X;
    nodes.push({
      id: root.id,
      type: "teamRoot",
      position: { x: Math.max(0, (totalWidth - ROOT_W) / 2), y: 0 },
      data: { label: root.label || "A.I.D" },
    });
  }

  const top = ROOT_H + GAP_Y;
  for (const cluster of clusters) {
    const col = colHeights.indexOf(Math.min(...colHeights));
    const x = col * (DEPT_W + GAP_X);
    const y = top + colHeights[col];
    nodes.push({
      id: cluster.dept.id,
      type: "teamDept",
      position: { x, y },
      data: { label: cluster.dept.label },
    });
    if (root) {
      edges.push({ id: `${root.id}-${cluster.dept.id}`, source: root.id, target: cluster.dept.id });
    }
    cluster.agents.forEach((agent, index) => {
      const eng = agent.engineerId ? engineersById.get(agent.engineerId) : undefined;
      const ax = x - (AGENT_W - DEPT_W) / 2;
      const ay = y + DEPT_H + AGENT_GAP + index * (AGENT_H + AGENT_GAP);
      nodes.push({
        id: agent.id,
        type: "teamAgent",
        position: { x: ax, y: ay },
        data: {
          engineerId: eng?.id || agent.engineerId || "",
          name: eng?.name || agent.label,
          role: eng?.id || agent.engineerId || agent.label,
          department: cluster.dept.label,
          kinds: (eng?.kinds || agent.kinds || []) as VKind[],
          source: eng?.source || "plugin",
          hired: eng?.source === "hired",
        },
      });
      edges.push({ id: `${cluster.dept.id}-${agent.id}`, source: cluster.dept.id, target: agent.id });
    });
    const stack = DEPT_H + AGENT_GAP + cluster.agents.length * (AGENT_H + AGENT_GAP) + GAP_Y;
    colHeights[col] += stack;
  }

  return { nodes, edges };
}
