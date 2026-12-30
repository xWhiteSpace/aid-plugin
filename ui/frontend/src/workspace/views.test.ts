import { describe, expect, it } from "vitest";
import {
  DEFAULT_WORKSPACE_VIEW,
  REMOVED_CHART_VIEWS,
  WORKSPACE_VIEW_IDS,
  WORKSPACE_VIEW_TITLES,
  isWorkspaceViewId,
} from "./views";

describe("workspace view ids", () => {
  it("uses Conceptual, Prototype, and Digital Twin", () => {
    expect([...WORKSPACE_VIEW_IDS]).toEqual(["conceptual", "prototype", "digital-twin"]);
    expect(WORKSPACE_VIEW_TITLES.conceptual).toBe("Conceptual");
    expect(WORKSPACE_VIEW_TITLES.prototype).toBe("Prototype");
    expect(WORKSPACE_VIEW_TITLES["digital-twin"]).toBe("Digital Twin");
  });

  it("opens Digital Twin", () => {
    expect(DEFAULT_WORKSPACE_VIEW).toBe("digital-twin");
    expect(isWorkspaceViewId(DEFAULT_WORKSPACE_VIEW)).toBe(true);
  });

  it("does not keep AI, Responsibility, or Stage as views", () => {
    for (const id of REMOVED_CHART_VIEWS) {
      expect(isWorkspaceViewId(id)).toBe(false);
      expect(WORKSPACE_VIEW_IDS).not.toContain(id);
    }
    expect(isWorkspaceViewId("ai")).toBe(false);
    expect(isWorkspaceViewId("responsibility")).toBe(false);
    expect(isWorkspaceViewId("stage")).toBe(false);
  });
});
