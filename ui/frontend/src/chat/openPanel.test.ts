import { describe, expect, it } from "vitest";
import { openPanelFor, paneFromTitle, resolveOpenPanel } from "./openPanel";

describe("openPanelFor", () => {
  it("maps the focused center pane to the write target", () => {
    expect(openPanelFor("team", "digital-twin")).toBe("ai-team");
    expect(openPanelFor("hierarchy", "digital-twin")).toBe("hierarchy");
    expect(openPanelFor("workspace", "conceptual")).toBe("conceptual");
    expect(openPanelFor("workspace", "prototype")).toBe("prototype");
    expect(openPanelFor("projects", "digital-twin")).toBe("projects");
  });

  it("reads the visible center title", () => {
    expect(paneFromTitle("AI Team")).toBe("team");
    expect(paneFromTitle("Hierarchy")).toBe("hierarchy");
    expect(paneFromTitle("Development")).toBe("workspace");
  });

  it("keeps the fallback panel when no center pane is visible", () => {
    expect(resolveOpenPanel("ai-team", "digital-twin")).toBe("ai-team");
    expect(resolveOpenPanel("hierarchy", "conceptual")).toBe("hierarchy");
  });
});
