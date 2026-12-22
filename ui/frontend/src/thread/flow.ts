import type { ThreadLink, ThreadType } from "./types";

export const FLOW_HOPS = 6;

export type FlowEnds = { src: string; dst: string };

export function typeFlow(link: ThreadLink, types: ThreadType[]): string {
  if (link.flow) return link.flow;
  const spec = types.find((row) => row.id === link.type);
  return spec?.flow || "none";
}

export function flowEnds(link: ThreadLink, types: ThreadType[] = []): FlowEnds | null {
  if (link.hidden) return null;
  if (link.state && link.state !== "live") return null;
  const flow = typeFlow(link, types);
  if (flow === "none") return null;
  if (flow === "reverse") return { src: link.to_id, dst: link.from_id };
  return { src: link.from_id, dst: link.to_id };
}

function walk(start: string, links: ThreadLink[], types: ThreadType[], hops: number, dir: "up" | "down"): string[] {
  const adj = new Map<string, string[]>();
  for (const link of links) {
    const ends = flowEnds(link, types);
    if (!ends) continue;
    const from = dir === "down" ? ends.src : ends.dst;
    const to = dir === "down" ? ends.dst : ends.src;
    const list = adj.get(from) || [];
    list.push(to);
    adj.set(from, list);
  }
  const seen = new Set<string>([start]);
  const order = [start];
  let frontier = [start];
  for (let depth = 0; depth < hops; depth += 1) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const dest of adj.get(id) || []) {
        if (seen.has(dest)) continue;
        seen.add(dest);
        order.push(dest);
        next.push(dest);
      }
    }
    frontier = next;
    if (!frontier.length) break;
  }
  return order;
}

export function highlightItem(
  start: string,
  links: ThreadLink[],
  types: ThreadType[] = [],
  hops = FLOW_HOPS,
): { nodes: Set<string>; edges: Set<string> } {
  const down = walk(start, links, types, hops, "down");
  const up = walk(start, links, types, hops, "up");
  const nodes = new Set<string>([...down, ...up]);
  const edges = new Set<string>();
  for (const link of links) {
    const ends = flowEnds(link, types);
    if (!ends) continue;
    if (nodes.has(ends.src) && nodes.has(ends.dst)) {
      edges.add(linkKey(link));
    }
  }
  return { nodes, edges };
}

export function highlightLink(
  link: ThreadLink,
  links: ThreadLink[],
  types: ThreadType[] = [],
  hops = FLOW_HOPS,
): { nodes: Set<string>; edges: Set<string> } {
  const ends = flowEnds(link, types);
  const nodes = new Set<string>([link.from_id, link.to_id]);
  const edges = new Set<string>([linkKey(link)]);
  if (!ends) {
    return { nodes, edges };
  }
  const before = highlightItem(ends.src, links, types, hops);
  const after = highlightItem(ends.dst, links, types, hops);
  for (const id of before.nodes) nodes.add(id);
  for (const id of after.nodes) nodes.add(id);
  for (const id of before.edges) edges.add(id);
  for (const id of after.edges) edges.add(id);
  return { nodes, edges };
}

export function linkKey(link: Pick<ThreadLink, "from_id" | "type" | "to_id">): string {
  return `${link.from_id}|${link.type}|${link.to_id}`;
}

export function edgeMoves(link: ThreadLink, types: ThreadType[] = []): boolean {
  const flow = typeFlow(link, types);
  if (flow === "none") return false;
  if (link.type === "blocks") return !!link.waiting;
  return true;
}
