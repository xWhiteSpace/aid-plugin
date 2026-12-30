import type { OrgNode } from "../types";

export function removeKeepingChain(nodes: OrgNode[], id: string): OrgNode[] {
  const target = nodes.find((node) => node.id === id);
  if (!target) return nodes;
  const parentId = target.parentId ?? null;
  return nodes
    .filter((node) => node.id !== id)
    .map((node) => (node.parentId === id ? { ...node, parentId } : node));
}

export function canRemoveChartNode(
  node: OrgNode | undefined,
  engineers: Array<{ id: string; source: string }>,
): { ok: boolean; reason?: string; openDelete?: boolean } {
  if (!node) return { ok: false, reason: "That card is not on the chart." };
  if (node.id === "org-aid") return { ok: false, reason: "The A.I.D root stays on the chart." };
  if (node.engineerId) {
    const engineer = engineers.find((row) => row.id === node.engineerId);
    if (!engineer || engineer.source === "plugin") {
      return { ok: false, reason: "Plugin people stay on the team. Use Delete Engineer for a hired person." };
    }
    return { ok: false, reason: "Delete a hired engineer from the Delete Engineer dialog.", openDelete: true };
  }
  return { ok: true };
}
