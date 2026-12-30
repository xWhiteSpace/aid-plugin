import { describe, expect, it } from "vitest";
import { boxesOverlap, mergeSavedOrg, mergeTeamOrg, nodeBox, rosterToFlow, teamRosterOrg, teamToFlow } from "./teamLayout";
import type { Engineer, OrgNode } from "../types";

const org: OrgNode[] = [
  { id: "org-aid", type: "department", label: "A.I.D" },
  { id: "dept-build", type: "department", label: "Build", parentId: "org-aid" },
  { id: "role-adept", type: "role", label: "Adept", parentId: "dept-build", engineerId: "adept", kinds: ["UNT"] },
];

const engineers: Engineer[] = [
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
  it("appends hired engineers missing from org", () => {
    const merged = mergeTeamOrg(org, engineers);
    expect(merged.some((n) => n.engineerId === "heat")).toBe(true);
    expect(merged.some((n) => n.id === "dept-hired")).toBe(true);
  });
});

describe("saved roster layout", () => {
  it("keeps a dragged card after the roster is rebuilt", () => {
    const saved: OrgNode[] = [
      { id: "org-aid", type: "role", label: "A.I.D", engineerId: "aid", x: 40, y: 12 },
      { id: "role-adept", type: "role", label: "Adept", parentId: "org-aid", engineerId: "adept", x: 210, y: 260 },
    ];
    const roster = teamRosterOrg(saved, engineers);
    expect(roster.find((node) => node.id === "role-adept")).toMatchObject({ x: 210, y: 260 });
    const dragged = new Map([["role-adept", { x: 320, y: 180 }]]);
    const { nodes } = rosterToFlow(saved, engineers, dragged);
    expect(nodes.find((node) => node.id === "role-adept")?.position).toEqual({ x: 320, y: 180 });
    expect(nodes.find((node) => node.id === "org-aid")?.position).toEqual({ x: 40, y: 12 });
  });

  it("adds a missing hired engineer without moving saved cards", () => {
    const saved: OrgNode[] = [
      { id: "org-aid", type: "role", label: "A.I.D", engineerId: "aid", x: 8, y: 8 },
      { id: "role-adept", type: "role", label: "Adept", parentId: "org-aid", engineerId: "adept", x: 24, y: 96 },
    ];
    const merged = mergeSavedOrg(saved, engineers);
    expect(merged.find((node) => node.id === "role-adept")).toMatchObject({ x: 24, y: 96 });
    expect(merged.some((node) => node.engineerId === "heat")).toBe(true);
  });
});

describe("teamToFlow", () => {
  it("builds readable agent nodes with department edges", () => {
    const { nodes, edges } = teamToFlow(org, engineers);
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
    expect(hired?.data).toMatchObject({ name: "Heat Engineer", department: "Hired", hired: true });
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
