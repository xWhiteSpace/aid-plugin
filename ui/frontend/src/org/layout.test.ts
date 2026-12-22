import { describe, expect, it } from "vitest";
import { parseIssueRefs } from "../api";
import { connectionError, inferDirection, mergePositions, orgToFlow } from "./layout";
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
    const parent = nodes.find((n) => n.id === "org");
    const child = nodes.find((n) => n.id === "role");
    expect(child && parent && child.position.y).toBeGreaterThan(parent?.position.y ?? 0);
  });

  it("lays a child to the right in left-to-right view", () => {
    const org: OrgNode[] = [
      { id: "org", type: "department", label: "A.I.D" },
      { id: "role", type: "role", label: "Adept", parentId: "org", engineerId: "adept" },
    ];
    const { nodes } = orgToFlow(org, "LR");
    const parent = nodes.find((n) => n.id === "org");
    const child = nodes.find((n) => n.id === "role");
    expect(child && parent && child.position.x).toBeGreaterThan(parent?.position.x ?? 0);
    expect(child?.data.direction).toBe("LR");
  });

  it("keeps a saved spot and parks a new node beside its parent", () => {
    const org: OrgNode[] = [
      { id: "org", type: "department", label: "A.I.D", x: 10, y: 10 },
      { id: "role", type: "role", label: "Adept", parentId: "org", engineerId: "adept" },
    ];
    const flow = orgToFlow(org, "TB");
    const remembered = new Map<string, { x: number; y: number }>([["org", { x: 10, y: 10 }]]);
    const merged = mergePositions(flow.nodes, org, "TB", remembered, true);
    expect(merged.find((n) => n.id === "org")?.position).toEqual({ x: 10, y: 10 });
    expect(merged.find((n) => n.id === "role")?.position.y).toBe(120);
  });

  it("rejects a loop and a deliverable hanging off a department", () => {
    const org: OrgNode[] = [
      { id: "org", type: "department", label: "A.I.D" },
      { id: "role", type: "role", label: "Adept", parentId: "org" },
      { id: "del", type: "deliverable", label: "Need", parentId: "role", kind: "USR" },
    ];
    expect(connectionError(org, "role", "org")).toMatch(/loop/);
    expect(connectionError(org, "org", "del")).toMatch(/role/);
    expect(connectionError(org, "role", "del")).toBeNull();
    const nested: OrgNode[] = [
      { id: "org-aid", type: "department", label: "A.I.D" },
      { id: "dept-design", type: "department", label: "Design", parentId: "org-aid" },
      { id: "dept-build", type: "department", label: "Build", parentId: "org-aid" },
    ];
    expect(connectionError(nested, "dept-design", "dept-build")).toMatch(/team/);
  });

  it("reads direction from saved positions", () => {
    const org: OrgNode[] = [
      { id: "org", type: "department", label: "A.I.D", x: 0, y: 0 },
      { id: "role", type: "role", label: "Adept", parentId: "org", x: 220, y: 4 },
    ];
    expect(inferDirection(org)).toBe("LR");
  });
});

describe("parseIssueRefs", () => {
  it("collects issue numbers", () => {
    expect(parseIssueRefs("See #12 and #3 plus #12")).toEqual([12, 3]);
  });
});
