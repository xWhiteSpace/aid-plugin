import { describe, expect, it, vi } from "vitest";
import { stampPositions } from "./layout";
import {
  ISSUE_REFRESH_MS,
  OLD_ISSUE_REFRESH_MS,
  applyLiveWorkRefresh,
  applyNodeDrag,
  keepDraggedPositions,
  liveWorkBadge,
  positionsFromNodes,
  sameIssuePayload,
} from "./chartRefresh";
import type { Issue, OrgNode } from "../types";

const issues: Issue[] = [
  {
    id: 1,
    number: 1,
    title: "USR UI",
    state: "open",
    body: "",
    labels: ["USR"],
    kind: "USR",
    url: "https://example.test/1",
  },
];

describe("chart refresh", () => {
  it("polls less often than the old 8s rebuild", () => {
    expect(ISSUE_REFRESH_MS).toBeGreaterThan(OLD_ISSUE_REFRESH_MS);
  });

  it("skips the chart update when the issue payload is unchanged", () => {
    expect(sameIssuePayload(issues, issues.map((issue) => ({ ...issue })))).toBe(true);
    expect(sameIssuePayload(issues, [{ ...issues[0], state: "closed" }])).toBe(false);
  });

  it("keeps a dragged node after the old refresh interval and records the save", async () => {
    vi.useFakeTimers();
    let nodes: OrgNode[] = [
      { id: "org-aid", type: "department", label: "A.I.D", x: 24, y: 16 },
      {
        id: "role-adept",
        type: "role",
        label: "Adept",
        parentId: "org-aid",
        engineerId: "adept",
        x: 24,
        y: 96,
      },
      {
        id: "del-1",
        type: "deliverable",
        label: "USR UI",
        parentId: "role-adept",
        kind: "USR",
        issueNumber: 1,
        issueTitle: "USR UI",
        x: 24,
        y: 176,
      },
    ];
    const saved: OrgNode[][] = [];
    nodes = applyNodeDrag(nodes, "role-adept", 210, 260);
    saved.push(stampPositions(nodes, positionsFromNodes(nodes)));

    const poll = setTimeout(() => {
      const nextIssues = issues.map((issue) => ({ ...issue, state: "closed", title: "USR UI closed" }));
      if (sameIssuePayload(issues, nextIssues)) return;
      nodes = keepDraggedPositions(applyLiveWorkRefresh(nodes, nextIssues), positionsFromNodes(nodes));
    }, OLD_ISSUE_REFRESH_MS);

    await vi.advanceTimersByTimeAsync(OLD_ISSUE_REFRESH_MS);
    clearTimeout(poll);

    const dragged = nodes.find((node) => node.id === "role-adept");
    expect(dragged?.x).toBe(210);
    expect(dragged?.y).toBe(260);
    expect(saved[0].find((node) => node.id === "role-adept")).toMatchObject({ x: 210, y: 260 });
    expect(liveWorkBadge(nodes.find((node) => node.id === "del-1")!, nodes, [
      { ...issues[0], state: "closed", title: "USR UI closed" },
    ])).toEqual({ state: "closed", label: "Closed" });
    vi.useRealTimers();
  });
});
