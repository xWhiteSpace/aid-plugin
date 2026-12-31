import type { Node } from "@xyflow/react";

export function applyCardChrome<T extends Node>(
  nodes: T[],
  sizes: Record<string, { width: number; height: number }>,
): T[] {
  return nodes.map((node) => {
    const size = sizes[node.id];
    const label =
      (node.data as { label?: string; name?: string } | undefined)?.label ||
      (node.data as { name?: string } | undefined)?.name ||
      node.id;
    const next = {
      ...node,
      ariaLabel: String(label),
      style: size ? { ...node.style, width: size.width, height: size.height } : node.style,
    };
    delete next.dragHandle;
    return next;
  });
}

export function markSelected<T extends Node>(nodes: T[], ids: Iterable<string>): T[] {
  const selected = new Set(ids);
  return nodes.map((node) => ({ ...node, selected: selected.has(node.id) }));
}
