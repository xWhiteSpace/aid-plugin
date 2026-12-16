import { describe, expect, it } from "vitest";
import { mergeTeamOrg, teamToFlow } from "./teamLayout";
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
});
