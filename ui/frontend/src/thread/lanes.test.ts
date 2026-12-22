import { describe, expect, it } from "vitest";
import { groupByLane, laneSize } from "./lanes";
import type { ThreadItem, ThreadLane } from "./types";

const lanes: ThreadLane[] = [
  { id: "SYS.1", name: "Requirements Elicitation", colour: "violet" },
  { id: "SWE.3", name: "Software Detailed Design and Unit Construction", colour: "teal" },
  { id: "VAL.1", name: "Validation", colour: "green" },
  { id: "shared", name: "Shared", colour: "grey" },
  { id: "none", name: "No stage", colour: "grey" },
];

function item(id: string, lane: string, type = "record"): ThreadItem {
  return { id, type, title: id, data: {}, lane };
}

describe("lane grouping", () => {
  it("keeps display order and counts items in each lane", () => {
    const groups = groupByLane(
      [
        item("record:USR-ACME-007", "SYS.1"),
        item("issue:42", "SWE.3", "issue"),
        item("record:TST-ACME-044", "VAL.1", "test"),
        item("file:README.md", "shared", "file"),
        item("issue:99", "none", "issue"),
      ],
      lanes,
    );
    expect(groups.map((group) => group.lane.id)).toEqual(["SYS.1", "SWE.3", "VAL.1", "shared", "none"]);
    expect(groups.map((group) => group.count)).toEqual([1, 1, 1, 1, 1]);
  });

  it("filters to the chosen stages", () => {
    const groups = groupByLane(
      [item("issue:42", "SWE.3", "issue"), item("record:USR-ACME-007", "SYS.1")],
      lanes,
      {},
      ["SWE.3"],
    );
    expect(groups).toHaveLength(1);
    expect(groups[0].lane.id).toBe("SWE.3");
    expect(groups[0].count).toBe(1);
  });

  it("collapses a lane to a count", () => {
    const groups = groupByLane(
      [item("issue:42", "SWE.3", "issue"), item("issue:43", "SWE.3", "issue")],
      lanes,
      { "SWE.3": true },
    );
    const swe = groups.find((group) => group.lane.id === "SWE.3");
    expect(swe?.collapsed).toBe(true);
    expect(swe?.count).toBe(2);
    expect(laneSize(swe!).width).toBeLessThan(laneSize({ ...swe!, collapsed: false }).width);
  });
});
