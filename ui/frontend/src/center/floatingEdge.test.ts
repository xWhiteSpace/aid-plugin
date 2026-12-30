import { describe, expect, it } from "vitest";
import { Position, type InternalNode, type Node } from "@xyflow/react";
import { getEdgeParams, getEdgePosition, getNodeIntersection } from "./floatingEdge";

function fakeNode(id: string, x: number, y: number, width = 160, height = 56): InternalNode<Node> {
  return {
    id,
    position: { x, y },
    data: {},
    measured: { width, height },
    internals: { positionAbsolute: { x, y } },
  } as InternalNode<Node>;
}

describe("floating edges", () => {
  it("attaches to the facing side instead of a fixed top or bottom", () => {
    const left = fakeNode("a", 0, 0);
    const right = fakeNode("b", 240, 0);
    const start = getNodeIntersection(left, right);
    const end = getNodeIntersection(right, left);
    expect(getEdgePosition(left, start)).toBe(Position.Right);
    expect(getEdgePosition(right, end)).toBe(Position.Left);
  });

  it("moves the attachment toward a corner when the other card is diagonal", () => {
    const source = fakeNode("a", 0, 0);
    const target = fakeNode("b", 220, 180);
    const params = getEdgeParams(source, target);
    expect(params.sx).toBeGreaterThan(80);
    expect(params.sy).toBeGreaterThan(28);
    expect(params.tx).toBeLessThan(300);
    expect(params.ty).toBeLessThan(208);
  });
});
