import type { Node } from "@xyflow/react";
import type { OrgNode } from "../types";

type Sized = {
  width?: number;
  height?: number;
  style?: Node["style"];
  measured?: { width?: number; height?: number };
};

function sizeOf(node: Sized, fallbackW: number, fallbackH: number): { w: number; h: number } {
  const styleW = typeof node.style?.width === "number" ? node.style.width : 0;
  const styleH = typeof node.style?.height === "number" ? node.style.height : 0;
  return {
    w: node.measured?.width || node.width || styleW || fallbackW,
    h: node.measured?.height || node.height || styleH || fallbackH,
  };
}

export function absolutePosition(
  node: Pick<Node, "id" | "position" | "parentId">,
  byId: Map<string, Pick<Node, "id" | "position" | "parentId">>,
): { x: number; y: number } {
  let x = node.position.x;
  let y = node.position.y;
  let parentId = node.parentId;
  const seen = new Set<string>();
  while (parentId && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = byId.get(parentId);
    if (!parent) break;
    x += parent.position.x;
    y += parent.position.y;
    parentId = parent.parentId;
  }
  return { x, y };
}

export function positionsAbsolute<T extends Node>(nodes: T[]): Map<string, { x: number; y: number }> {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const out = new Map<string, { x: number; y: number }>();
  for (const node of nodes) out.set(node.id, absolutePosition(node, byId));
  return out;
}

function descendantsOf(org: OrgNode[], rootId: string): string[] {
  const kids = new Map<string, string[]>();
  for (const node of org) {
    if (!node.parentId) continue;
    const list = kids.get(node.parentId) || [];
    list.push(node.id);
    kids.set(node.parentId, list);
  }
  const out: string[] = [];
  const stack = [...(kids.get(rootId) || [])];
  while (stack.length) {
    const id = stack.pop() as string;
    out.push(id);
    for (const child of kids.get(id) || []) stack.push(child);
  }
  return out;
}

export function applyDepartmentGroups<T extends Node>(nodes: T[], org: OrgNode[]): T[] {
  const orgById = new Map(org.map((node) => [node.id, node]));
  const next = nodes.map((node) => ({
    ...node,
    position: { ...node.position },
    style: node.style ? { ...node.style } : node.style,
    data: node.data,
  }));
  const byId = new Map(next.map((node) => [node.id, node]));
  const departments = org.filter((node) => node.type === "department");

  const boxes = new Map<string, { x: number; y: number; w: number; h: number }>();
  for (const dept of departments) {
    const card = byId.get(dept.id);
    if (!card) continue;
    const kids = descendantsOf(org, dept.id).filter((id) => byId.has(id));
    if (!kids.length) continue;
    const members = [card, ...kids.map((id) => byId.get(id) as T)];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const member of members) {
      const size = sizeOf(member, 160, 56);
      minX = Math.min(minX, member.position.x);
      minY = Math.min(minY, member.position.y);
      maxX = Math.max(maxX, member.position.x + size.w);
      maxY = Math.max(maxY, member.position.y + size.h);
    }
    const pad = 28;
    boxes.set(dept.id, {
      x: minX - pad,
      y: minY - pad,
      w: maxX - minX + pad * 2,
      h: maxY - minY + pad * 2 + 12,
    });
  }

  for (const node of next) {
    const box = boxes.get(node.id);
    if (!box) continue;
    node.position = { x: box.x, y: box.y };
    node.style = { ...node.style, width: box.w, height: box.h };
    node.zIndex = 0;
    (node as T & { dragHandle?: string }).dragHandle = ".chart-drag-handle";
    node.data = { ...(node.data as object), grouped: true } as T["data"];
  }

  for (const node of next) {
    const orgNode = orgById.get(node.id);
    const parentId = orgNode?.parentId;
    if (!parentId || !boxes.has(parentId)) continue;
    const parentBox = boxes.get(parentId);
    if (!parentBox) continue;
    node.parentId = parentId;
    node.extent = "parent";
    node.position = {
      x: node.position.x - parentBox.x,
      y: node.position.y - parentBox.y,
    };
    node.zIndex = 1;
  }

  return next;
}
