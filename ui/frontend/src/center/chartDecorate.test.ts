import { describe, expect, it } from "vitest";
import type { Node } from "@xyflow/react";
import { applyCardChrome } from "./chartDecorate";

describe("applyCardChrome", () => {
  it("lets the whole card drag by dropping a title-strip drag handle", () => {
    const nodes: Node[] = [
      {
        id: "org-aid",
        position: { x: 0, y: 0 },
        data: { label: "A.I.D" },
        dragHandle: ".chart-drag-handle",
      },
    ];
    const [card] = applyCardChrome(nodes, { "org-aid": { width: 180, height: 64 } });
    expect(card.dragHandle).toBeUndefined();
    expect(card.ariaLabel).toBe("A.I.D");
    expect(card.style).toEqual({ width: 180, height: 64 });
  });
});
