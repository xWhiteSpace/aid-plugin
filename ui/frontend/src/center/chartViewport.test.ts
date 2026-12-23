import { describe, expect, it } from "vitest";
import { boundsCenter, viewportForCenter } from "./chartViewport";

describe("viewportForCenter", () => {
  it("centers a point in the full pane when the drawer is closed", () => {
    expect(
      viewportForCenter({
        paneWidth: 800,
        paneHeight: 600,
        insetRight: 0,
        point: { x: 100, y: 50 },
        zoom: 1,
      }),
    ).toEqual({ x: 300, y: 250, zoom: 1 });
  });

  it("centers a point in the area left of the property drawer", () => {
    expect(
      viewportForCenter({
        paneWidth: 800,
        paneHeight: 600,
        insetRight: 320,
        point: { x: 100, y: 50 },
        zoom: 1,
      }),
    ).toEqual({ x: 140, y: 250, zoom: 1 });
  });

  it("centers a point above the bottom dialogue", () => {
    expect(
      viewportForCenter({
        paneWidth: 800,
        paneHeight: 600,
        insetRight: 0,
        insetBottom: 200,
        point: { x: 100, y: 50 },
        zoom: 1,
      }),
    ).toEqual({ x: 300, y: 150, zoom: 1 });
  });
});

describe("boundsCenter", () => {
  it("returns the midpoint of a node or edge bounds", () => {
    expect(boundsCenter({ x: 10, y: 20, width: 40, height: 10 })).toEqual({ x: 30, y: 25 });
  });
});
