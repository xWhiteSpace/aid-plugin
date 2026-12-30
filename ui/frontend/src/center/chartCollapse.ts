export type ParentLink = {
  id: string;
  parentId?: string | null;
};

export function descendantIds(nodes: ParentLink[], rootId: string): string[] {
  const kids = new Map<string, string[]>();
  for (const node of nodes) {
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

export function hiddenByCollapse(nodes: ParentLink[], collapsed: Iterable<string>): Set<string> {
  const hidden = new Set<string>();
  for (const id of collapsed) {
    for (const child of descendantIds(nodes, id)) hidden.add(child);
  }
  return hidden;
}

export function visibleAfterCollapse<T extends ParentLink>(nodes: T[], collapsed: Iterable<string>): T[] {
  const hidden = hiddenByCollapse(nodes, collapsed);
  return nodes.filter((node) => !hidden.has(node.id));
}
