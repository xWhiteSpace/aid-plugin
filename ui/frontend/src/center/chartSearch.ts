export type SearchableCard = {
  id: string;
  data?: {
    label?: string;
    name?: string;
    engineerId?: string | null;
    orgType?: string;
    description?: string;
  };
};

export function cardSearchText(node: SearchableCard): string {
  const data = node.data || {};
  return [node.id, data.label, data.name, data.engineerId, data.orgType, data.description]
    .filter((part) => typeof part === "string" && part)
    .join(" ")
    .toLowerCase();
}

export function matchCards<T extends SearchableCard>(nodes: T[], query: string): T[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  return nodes.filter((node) => cardSearchText(node).includes(needle));
}

export function firstCardMatch<T extends SearchableCard>(nodes: T[], query: string): T | null {
  return matchCards(nodes, query)[0] ?? null;
}
