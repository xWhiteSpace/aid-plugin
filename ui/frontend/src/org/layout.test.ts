import { describe, expect, it } from "vitest";
import { parseIssueRefs } from "../api";
import { collaboratesFlowEdges, connectionError, inferDirection, mergePositions, orgToFlow, relationshipFor } from "./layout";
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
    expect(edges.find((edge) => edge.target === "role")?.label).toBe("reports-to");
    expect(edges.find((edge) => edge.target === "del")?.label).toBe("produces");
    const xs = new Set(nodes.map((n) => n.position.x));
    const ys = new Set(nodes.map((n) => n.position.y));
    expect(xs.size + ys.size).toBeGreaterThan(2);
    const parent = nodes.find((n) => n.id === "org");
    const child = nodes.find((n) => n.id === "role");
    expect(child && parent && child.position.y).toBeGreaterThan(parent?.position.y ?? 0);
  });

  it("keeps stage and artifact nodes on the saved chart", () => {
    const org: OrgNode[] = [
      { id: "org-aid", type: "role", label: "A.I.D", engineerId: "aid" },
      { id: "stage-aid-sys-1", type: "stage", label: "SYS.1", parentId: "org-aid", engineerId: "aid" },
      { id: "artifact-aid-plan", type: "artifact", label: "Plan", parentId: "org-aid", engineerId: "aid" },
    ];
    const { nodes, edges } = orgToFlow(org);
    expect(nodes.map((node) => node.type).sort()).toEqual(["artifact", "role", "stage"]);
    expect(edges).toHaveLength(2);
    expect(edges.find((edge) => edge.target === "stage-aid-sys-1")?.label).toBe("owns-stage");
    expect(edges.find((edge) => edge.target === "artifact-aid-plan")?.label).toBe("produces");
    expect(relationshipFor({ type: "role" })).toBe("reports-to");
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
  });

  it("reads direction from saved positions", () => {
    const org: OrgNode[] = [
      { id: "org", type: "department", label: "A.I.D", x: 0, y: 0 },
      { id: "role", type: "role", label: "Adept", parentId: "org", x: 220, y: 4 },
    ];
    expect(inferDirection(org)).toBe("LR");
  });
});

describe("collaboratesFlowEdges", () => {
  it("draws a collaborates edge between two existing cards", () => {
    const edges = collaboratesFlowEdges(
      [
        { id: "collaborates:role-adept:role-functional-specs", source: "role-adept", target: "role-functional-specs", relationship: "collaborates" },
        { id: "reports-to:role-adept:org-aid", source: "role-adept", target: "org-aid", relationship: "reports-to" },
      ],
      new Set(["role-adept", "role-functional-specs", "org-aid"]),
    );
    expect(edges).toHaveLength(1);
    expect(edges[0]?.label).toBe("collaborates");
    expect(edges[0]?.source).toBe("role-adept");
    expect(edges[0]?.target).toBe("role-functional-specs");
  });
});

describe("parseIssueRefs", () => {
  it("collects issue numbers", () => {
    expect(parseIssueRefs("See #12 and #3 plus #12")).toEqual([12, 3]);
  });
});
