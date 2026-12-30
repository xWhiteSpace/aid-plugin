import { describe, expect, it } from "vitest";
import { snapPoint, snapValue } from "./chartSnap";

describe("snap to grid", () => {
  it("rounds a coordinate to the nearest grid line", () => {
    expect(snapValue(23, 16)).toBe(16);
    expect(snapValue(25, 16)).toBe(32);
    expect(snapPoint({ x: 18, y: 31 }, [16, 16])).toEqual({ x: 16, y: 32 });
  });
});
