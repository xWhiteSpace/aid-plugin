import { describe, expect, it } from "vitest";
import { parseIssueRefs } from "../api";
import { orgToFlow } from "./layout";
import type { OrgNode } from "../types";

describe("orgToFlow", () => {
  it("lays out parent and child with an edge", () => {
    const org: OrgNode[] = [
      { id: "org", type: "department", label: "A.I.D" },
      { id: "role", type: "role", label: "Adept", parentId: "org", engineerId: "adept" },
      {
        id: "del",
        type: "deliverable",
        label: "USR UI",
        parentId: "role",
        kind: "USR",
        issueNumber: 1,
      },
    ];
    const { nodes, edges } = orgToFlow(org);
    expect(nodes).toHaveLength(3);
    expect(edges).toHaveLength(2);
    const xs = new Set(nodes.map((n) => n.position.x));
    const ys = new Set(nodes.map((n) => n.position.y));
    expect(xs.size + ys.size).toBeGreaterThan(2);
  });
});

describe("parseIssueRefs", () => {
  it("collects issue numbers", () => {
    expect(parseIssueRefs("See #12 and #3 plus #12")).toEqual([12, 3]);
  });
});
