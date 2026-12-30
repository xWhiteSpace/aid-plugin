import { describe, expect, it } from "vitest";
import { descendantIds, hiddenByCollapse, visibleAfterCollapse } from "./chartCollapse";

const nodes = [
  { id: "org", parentId: null },
  { id: "dept", parentId: "org" },
  { id: "role", parentId: "dept" },
  { id: "del", parentId: "role" },
  { id: "other", parentId: "org" },
];

describe("collapse descendants", () => {
  it("collects every child under a department", () => {
    expect(descendantIds(nodes, "dept").sort()).toEqual(["del", "role"]);
  });

  it("hides descendants and keeps the parent card", () => {
    const hidden = hiddenByCollapse(nodes, ["dept"]);
    expect([...hidden].sort()).toEqual(["del", "role"]);
    expect(visibleAfterCollapse(nodes, ["dept"]).map((node) => node.id)).toEqual(["org", "dept", "other"]);
  });
});
