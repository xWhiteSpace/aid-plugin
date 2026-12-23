import { describe, expect, it } from "vitest";
import { issueProcess, liveWorkFromIssues, stagesForAgent, workForAgent } from "./stages";
import type { Issue } from "../types";

const issues: Issue[] = [
  {
    id: 21,
    number: 21,
    title: "USR-KTL-001 · SWE.3 Software Detailed Design and Unit Construction",
    state: "open",
    body: "",
    labels: ["SWE.3"],
    kind: null,
    url: "",
  },
  {
    id: 5,
    number: 5,
    title: "UNT: React Flow org chart",
    state: "open",
    body: "",
    labels: ["UNT"],
    kind: "UNT",
    url: "",
  },
  {
    id: 17,
    number: 17,
    title: "REQ-KTL-001 (PoC example)",
    state: "closed",
    body: "",
    labels: ["REQ"],
    kind: "REQ",
    url: "",
  },
];

describe("stages", () => {
  it("maps process owners and note takers", () => {
    expect(stagesForAgent("req-guardian")).toEqual(["SYS.2", "SWE.1"]);
    expect(stagesForAgent("adept")).toEqual(["SWE.3"]);
    expect(stagesForAgent("functional-specs")).toEqual(["SYS.2", "SYS.3"]);
    expect(stagesForAgent("last-boss")).toEqual([]);
  });

  it("reads a process id from a stage issue title", () => {
    expect(issueProcess(issues[0])).toBe("SWE.3");
    expect(issueProcess(issues[1])).toBeNull();
  });

  it("treats open stage and kind issues as live work", () => {
    const work = liveWorkFromIssues(issues);
    expect(work.map((row) => row.issueNumber)).toEqual([21, 5]);
    expect(workForAgent({ id: "adept", kinds: ["UNT"] }, work).map((row) => row.issueNumber)).toEqual([21, 5]);
    expect(workForAgent({ id: "req-guardian", kinds: ["USR", "REQ"] }, work)).toEqual([]);
  });
});
