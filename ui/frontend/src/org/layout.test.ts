import { describe, expect, it } from "vitest";
import { parseIssueRefs } from "../api";
import { connectionError, inferDirection, mergePositions, orgToFlow, typedEdgesFromNodes, visualOrgEdges } from "./layout";
import type { OrgEdge, OrgNode } from "../types";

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
    expect(merged.find((n) => n.id === "role")?.position.y).toBe(82);
  });

  it("renders stage and artifact as their own node types", () => {
    const org: OrgNode[] = [
      { id: "role-aid", type: "role", label: "A.I.D", engineerId: "aid" },
      { id: "stage-aid-sys-2", type: "stage", label: "SYS.2", parentId: "role-aid", engineerId: "aid" },
      { id: "artifact-aid-reqs", type: "artifact", label: "Requirements", parentId: "role-aid", engineerId: "aid" },
    ];
    const { nodes, edges } = orgToFlow(org);
    expect(nodes.find((node) => node.id === "stage-aid-sys-2")?.type).toBe("stage");
    expect(nodes.find((node) => node.id === "artifact-aid-reqs")?.type).toBe("artifact");
    expect(edges).toHaveLength(2);
  });

  it("draws typed reports-to edges from parent to child", () => {
    const org: OrgNode[] = [
      { id: "role-aid", type: "role", label: "A.I.D", engineerId: "aid" },
      { id: "role-req", type: "role", label: "Req Guardian", parentId: "role-aid", engineerId: "req-guardian" },
    ];
    const typed: OrgEdge[] = [
      { id: "reports-to:role-req:role-aid", source: "role-req", target: "role-aid", relationship: "reports-to" },
    ];
    const visual = visualOrgEdges(org, typed);
    expect(visual).toEqual([
      expect.objectContaining({ source: "role-aid", target: "role-req" }),
    ]);
    expect(typedEdgesFromNodes(org)[0]).toMatchObject({
      source: "role-req",
      target: "role-aid",
      relationship: "reports-to",
    });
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
  });

  it("keeps stage and artifact under a role", () => {
    const org: OrgNode[] = [
      { id: "role-aid", type: "role", label: "A.I.D" },
      { id: "role-req", type: "role", label: "Req Guardian", parentId: "role-aid" },
      { id: "stage-aid-sys-2", type: "stage", label: "SYS.2", parentId: "role-aid" },
      { id: "artifact-aid-reqs", type: "artifact", label: "Requirements", parentId: "role-aid" },
    ];
    expect(connectionError(org, "role-aid", "stage-aid-sys-2")).toBeNull();
    expect(connectionError(org, "stage-aid-sys-2", "artifact-aid-reqs")).toMatch(/role/);
    expect(connectionError(org, "artifact-aid-reqs", "role-req")).toMatch(/role/);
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
