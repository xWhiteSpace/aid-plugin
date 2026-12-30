import { describe, expect, it } from "vitest";
import { applyParent } from "./layout";
import {
  boxesOverlap,
  edgesFromOrg,
  mergeTeamOrg,
  nodeBox,
  rosterChanged,
  stampRosterPositions,
  teamRosterToFlow,
  teamToFlow,
} from "./teamLayout";
import type { Engineer, OrgNode } from "../types";

const org: OrgNode[] = [
  { id: "org-aid", type: "role", label: "A.I.D", engineerId: "aid", x: 40, y: 16 },
  { id: "role-adept", type: "role", label: "Adept", parentId: "org-aid", engineerId: "adept", kinds: ["UNT"], x: 40, y: 280 },
  {
    id: "stage-adept-swe-3",
    type: "stage",
    label: "SWE.3",
    parentId: "role-adept",
    engineerId: "adept",
    x: 12,
    y: 520,
  },
];

const engineers: Engineer[] = [
  {
    id: "aid",
    name: "A.I.D",
    description: "",
    instructions: "",
    kinds: [],
    source: "plugin",
  },
  {
    id: "adept",
    name: "Adept",
    description: "",
    instructions: "",
    kinds: ["UNT"],
    source: "plugin",
  },
  {
    id: "heat",
    name: "Heat Engineer",
    description: "",
    instructions: "",
    kinds: ["FNC"],
    source: "hired",
  },
];

describe("mergeTeamOrg", () => {
  it("appends a hired engineer missing from a saved org under A.I.D", () => {
    const merged = mergeTeamOrg(org, engineers);
    const hired = merged.find((node) => node.engineerId === "heat");
    expect(hired).toMatchObject({ id: "role-heat", parentId: "org-aid", label: "Heat Engineer" });
    expect(merged.find((node) => node.id === "role-adept")).toMatchObject({ x: 40, y: 280 });
    expect(merged.some((node) => node.id === "stage-adept-swe-3")).toBe(true);
    expect(rosterChanged(org, merged)).toBe(true);
  });

  it("drops a hired role when that engineer is gone", () => {
    const withHire: OrgNode[] = [
      ...org,
      { id: "role-heat", type: "role", label: "Heat Engineer", parentId: "org-aid", engineerId: "heat" },
    ];
    const merged = mergeTeamOrg(withHire, engineers.filter((row) => row.id !== "heat"));
    expect(merged.some((node) => node.engineerId === "heat")).toBe(false);
    expect(merged.some((node) => node.id === "role-adept")).toBe(true);
  });
});

describe("teamRosterToFlow", () => {
  it("draws saved role cards and keeps dragged positions", () => {
    const remembered = new Map([["role-adept", { x: 210, y: 260 }]]);
    const { nodes, edges } = teamRosterToFlow(org, engineers.slice(0, 2), [], remembered);
    const adept = nodes.find((node) => node.id === "role-adept");
    expect(adept?.type).toBe("teamAgent");
    expect(adept?.position).toEqual({ x: 210, y: 260 });
    expect(adept?.data).toMatchObject({ engineerId: "adept", name: "Adept", nodeClass: "AI Agent" });
    expect(nodes.some((node) => node.id === "stage-adept-swe-3")).toBe(false);
    expect(edges.some((edge) => edge.source === "org-aid" && edge.target === "role-adept")).toBe(true);
  });

  it("rewires a person to a new manager and writes the reports-to edge", () => {
    const withLead: OrgNode[] = [
      ...org,
      { id: "role-req-guardian", type: "role", label: "Req Guardian", parentId: "org-aid", engineerId: "req-guardian" },
    ];
    const next = applyParent(withLead, "role-req-guardian", "role-adept");
    expect(next.find((node) => node.id === "role-adept")?.parentId).toBe("role-req-guardian");
    expect(edgesFromOrg(next)).toContainEqual({
      id: "reports-to:role-adept:role-req-guardian",
      source: "role-adept",
      target: "role-req-guardian",
      relationship: "reports-to",
    });
  });

  it("stamps roster drags without moving hidden stage nodes", () => {
    const stamped = stampRosterPositions(org, new Map([["role-adept", { x: 300, y: 140 }]]));
    expect(stamped.find((node) => node.id === "role-adept")).toMatchObject({ x: 300, y: 140 });
    expect(stamped.find((node) => node.id === "stage-adept-swe-3")).toMatchObject({ x: 12, y: 520 });
  });
});

describe("teamToFlow", () => {
  it("builds readable agent nodes with department edges", () => {
    const deptOrg: OrgNode[] = [
      { id: "org-aid", type: "department", label: "A.I.D" },
      { id: "dept-build", type: "department", label: "Build", parentId: "org-aid" },
      { id: "role-adept", type: "role", label: "Adept", parentId: "dept-build", engineerId: "adept", kinds: ["UNT"] },
    ];
    const { nodes, edges } = teamToFlow(deptOrg, engineers);
    const agent = nodes.find((n) => n.type === "teamAgent" && n.id === "role-adept");
    expect(agent).toBeTruthy();
    expect(agent?.data).toMatchObject({
      engineerId: "adept",
      name: "Adept",
      role: "adept",
      department: "Build",
      kinds: ["UNT"],
    });
    expect(edges.some((e) => e.source === "dept-build" && e.target === "role-adept")).toBe(true);
    const hired = nodes.find((n) => n.id === "role-heat");
    expect(hired?.data).toMatchObject({ name: "Heat Engineer", hired: true, department: "Unassigned" });
  });

  it("keeps node boxes from overlapping", () => {
    const wide: OrgNode[] = [
      { id: "org-aid", type: "department", label: "A.I.D" },
      { id: "dept-requirements", type: "department", label: "Requirements", parentId: "org-aid" },
      { id: "dept-design", type: "department", label: "Design", parentId: "org-aid" },
      { id: "dept-build", type: "department", label: "Build", parentId: "org-aid" },
      { id: "dept-verify", type: "department", label: "Verify", parentId: "org-aid" },
      { id: "dept-knowledge", type: "department", label: "Knowledge", parentId: "org-aid" },
      { id: "dept-board", type: "department", label: "Board", parentId: "org-aid" },
      { id: "role-a", type: "role", label: "A", parentId: "dept-requirements", engineerId: "adept" },
      { id: "role-b", type: "role", label: "B", parentId: "dept-design", engineerId: "adept" },
      { id: "role-c", type: "role", label: "C", parentId: "dept-design", engineerId: "heat" },
      { id: "role-d", type: "role", label: "D", parentId: "dept-design", engineerId: "adept" },
      { id: "role-e", type: "role", label: "E", parentId: "dept-build", engineerId: "heat" },
      { id: "role-f", type: "role", label: "F", parentId: "dept-verify", engineerId: "adept" },
      { id: "role-g", type: "role", label: "G", parentId: "dept-knowledge", engineerId: "heat" },
      { id: "role-h", type: "role", label: "H", parentId: "dept-board", engineerId: "adept" },
    ];
    const { nodes } = teamToFlow(wide, engineers);
    const boxes = nodes.map(nodeBox);
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        expect(boxesOverlap(boxes[i], boxes[j]), `${nodes[i].id} overlaps ${nodes[j].id}`).toBe(false);
      }
    }
  });
});
