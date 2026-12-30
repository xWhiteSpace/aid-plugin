import type { Issue, OrgNode } from "../types";

/** The old chart poll rebuilt nodes every 8 seconds and dropped drags. */
export const OLD_ISSUE_REFRESH_MS = 8000;
/** Live-work issue poll. Slower than the old interval so a drag can settle and save. */
export const ISSUE_REFRESH_MS = 30000;

export type LiveWorkBadge = {
  state: string;
  label: string;
};

export function issuesPayloadKey(issues: Issue[]): string {
  return issues
    .map((issue) =>
      [issue.number, issue.state, issue.title, issue.kind ?? "", (issue.labels || []).join(",")].join(":"),
    )
    .join("|");
}

export function sameIssuePayload(current: Issue[], next: Issue[]): boolean {
  return issuesPayloadKey(current) === issuesPayloadKey(next);
}

export function applyNodeDrag(nodes: OrgNode[], id: string, x: number, y: number): OrgNode[] {
  return nodes.map((node) => (node.id === id ? { ...node, x, y } : node));
}

export function keepDraggedPositions(
  incoming: OrgNode[],
  remembered: ReadonlyMap<string, { x: number; y: number }>,
): OrgNode[] {
  return incoming.map((node) => {
    const pos = remembered.get(node.id);
    return pos ? { ...node, x: pos.x, y: pos.y } : node;
  });
}

export function positionsFromNodes(nodes: OrgNode[]): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>();
  for (const node of nodes) {
    if (typeof node.x === "number" && typeof node.y === "number") {
      out.set(node.id, { x: node.x, y: node.y });
    }
  }
  return out;
}

export function liveWorkBadge(node: OrgNode, nodes: OrgNode[], issues: Issue[]): LiveWorkBadge | null {
  if (node.type === "deliverable" && node.issueNumber != null) {
    const issue = issues.find((item) => item.number === node.issueNumber);
    if (!issue) return { state: "missing", label: "Missing" };
    const closed = issue.state === "closed";
    return { state: closed ? "closed" : "open", label: closed ? "Closed" : "Open" };
  }
  if (node.type === "role") {
    const kids = nodes.filter((item) => item.parentId === node.id && item.type === "deliverable");
    if (!kids.length) return null;
    const open = kids.filter((kid) => {
      const issue = issues.find((item) => item.number === kid.issueNumber);
      return issue ? issue.state !== "closed" : true;
    }).length;
    return { state: open ? "open" : "closed", label: `${open} open` };
  }
  return null;
}

/** Update live-work fields from issues. Positions and parents stay on the node. */
export function applyLiveWorkRefresh(nodes: OrgNode[], issues: Issue[]): OrgNode[] {
  return nodes.map((node) => {
    if (node.type !== "deliverable" || node.issueNumber == null) return node;
    const issue = issues.find((item) => item.number === node.issueNumber);
    if (!issue) return node;
    if (node.label === issue.title && node.issueTitle === issue.title) return node;
    return { ...node, label: issue.title, issueTitle: issue.title };
  });
}
