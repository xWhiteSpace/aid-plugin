import { describe, expect, it } from "vitest";
import { Position, type InternalNode, type Node } from "@xyflow/react";
import { getEdgeParams, getEdgePosition, getNodeIntersection, withFlowingEdges } from "./floatingEdge";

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

  it("animates the edges attached to the clicked node", () => {
    const edges = withFlowingEdges(
      [
        { id: "a-b", source: "a", target: "b" },
        { id: "b-c", source: "b", target: "c" },
        { id: "c-d", source: "c", target: "d" },
      ],
      { kind: "node", id: "b" },
    );
    expect(edges.filter((edge) => edge.animated).map((edge) => edge.id)).toEqual(["a-b", "b-c"]);
    expect(edges.find((edge) => edge.id === "c-d")?.animated).toBe(false);
  });

  it("puts the solid lines back when the selection is cleared", () => {
    const selected = withFlowingEdges(
      [
        { id: "a-b", source: "a", target: "b" },
        { id: "b-c", source: "b", target: "c" },
      ],
      { kind: "node", id: "b" },
    );
    const cleared = withFlowingEdges(selected, null);
    expect(cleared.every((edge) => !edge.animated)).toBe(true);
  });

  it("moves the flowing dashes when another node is clicked", () => {
    const first = withFlowingEdges(
      [
        { id: "a-b", source: "a", target: "b" },
        { id: "b-c", source: "b", target: "c" },
      ],
      { kind: "node", id: "a" },
    );
    const next = withFlowingEdges(first, { kind: "node", id: "c" });
    expect(next.filter((edge) => edge.animated).map((edge) => edge.id)).toEqual(["b-c"]);
  });
});
