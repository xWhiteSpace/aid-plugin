import { describe, expect, it } from "vitest";
import { createHistory, pushHistory, redoHistory, undoHistory } from "./chartHistory";

describe("chart history", () => {
  it("undoes and redoes a drag snapshot", () => {
    const start = createHistory({ x: 0 });
    const dragged = pushHistory(start, { x: 40 });
    const undone = undoHistory(dragged);
    expect(undone.present).toEqual({ x: 0 });
    expect(redoHistory(undone).present).toEqual({ x: 40 });
  });

  it("drops the redo branch after a new edit", () => {
    const start = createHistory("a");
    const next = pushHistory(pushHistory(start, "b"), "c");
    const undone = undoHistory(next);
    const branched = pushHistory(undone, "d");
    expect(branched.present).toBe("d");
    expect(redoHistory(branched).present).toBe("d");
  });
});
