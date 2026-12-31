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

  it("keeps the layout box until a saved card size replaces it", () => {
    const nodes: Node[] = [
      {
        id: "role-adept",
        position: { x: 0, y: 0 },
        data: { name: "Adept" },
        style: { width: 292, height: 268 },
      },
    ];
    const [kept] = applyCardChrome(nodes, {});
    expect(kept.style).toEqual({ width: 292, height: 268 });
    const [resized] = applyCardChrome(nodes, { "role-adept": { width: 507, height: 402 } });
    expect(resized.style).toEqual({ width: 507, height: 402 });
  });
});
