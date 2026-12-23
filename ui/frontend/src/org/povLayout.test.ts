import { describe, expect, it } from "vitest";
import { povToFlow } from "./povLayout";
import type { Engineer, Issue } from "../types";

const engineers: Engineer[] = [
  { id: "req-guardian", name: "Req Guardian", description: "Owns requirements.", instructions: "", kinds: ["USR", "REQ"], source: "plugin" },
  { id: "adept", name: "Adept", description: "Writes code.", instructions: "", kinds: ["UNT"], source: "plugin" },
  { id: "last-boss", name: "Last Boss", description: "Challenges stages.", instructions: "", kinds: ["TST", "REQ"], source: "plugin" },
];

const issues: Issue[] = [
  {
    id: 21,
    number: 21,
    title: "USR-KTL-001 · SWE.3 Software Detailed Design and Unit Construction",
    state: "open",
    body: "",
    labels: [],
    kind: null,
    url: "",
  },
];

describe("povToFlow", () => {
  it("shows agents under A.I.D and marks live work", () => {
    const { nodes, edges } = povToFlow("ai", engineers, issues);
    expect(nodes.some((node) => node.id === "dept-build")).toBe(false);
    const adept = nodes.find((node) => node.id === "agent-adept");
    expect(adept?.data).toMatchObject({ name: "Adept", working: true, stages: ["SWE.3"], nodeClass: "AI Agent", idNumber: "adept" });
    expect(edges.some((edge) => edge.source === "org-aid" && edge.target === "agent-adept" && edge.animated)).toBe(true);
  });

  it("hangs owners under their stage", () => {
    const { nodes, edges } = povToFlow("stage", engineers, issues);
    expect(nodes.some((node) => node.id === "stage-SWE.3")).toBe(true);
    expect(nodes.find((node) => node.id === "stage-SWE.3")?.data).toMatchObject({ nodeClass: "Stage" });
    expect(edges.some((edge) => edge.source === "stage-SWE.3" && edge.target === "stage-SWE.3-adept")).toBe(true);
    expect(nodes.some((node) => node.id === "agent-last-boss")).toBe(true);
  });

  it("groups agents under responsibility duties", () => {
    const { nodes, edges } = povToFlow("responsibility", engineers, issues);
    expect(nodes.some((node) => node.id === "duty-SWE.3")).toBe(true);
    expect(edges.some((edge) => edge.source === "duty-SWE.3" && edge.target === "duty-SWE.3-adept")).toBe(true);
    expect(nodes.some((node) => node.id === "duty-challenge")).toBe(true);
    expect(nodes.find((node) => node.id === "duty-challenge")?.data).toMatchObject({ nodeClass: "Duty" });
  });
});
