import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("shared dark canvas", () => {
  it("is the canvas Hierarchy and AI Team render", () => {
    const canvas = readFileSync(new URL("./AidCanvas.tsx", import.meta.url), "utf8");
    const org = readFileSync(new URL("../center/OrgChart.tsx", import.meta.url), "utf8");
    const team = readFileSync(new URL("../center/AiTeam.tsx", import.meta.url), "utf8");
    const thread = readFileSync(new URL("../thread/DigitalThread.tsx", import.meta.url), "utf8");
    const workspace = readFileSync(new URL("../board/WorkspaceCanvas.tsx", import.meta.url), "utf8");
    expect(canvas).toContain('forceColorMode="dark"');
    expect(canvas).toContain("MiniMap");
    expect(canvas).toContain("Controls");
    expect(canvas).toContain("BackgroundVariant.Dots");
    expect(canvas).not.toContain("hideAttribution");
    expect(canvas).not.toContain("proOptions");
    expect(org).toContain("AidCanvas");
    expect(team).toContain("AidCanvas");
    expect(thread).toContain("AidCanvas");
    expect(workspace).toContain("AidCanvas");
    expect(thread).toContain("nodesConnectable={editing}");
    expect(thread).toContain("Read-only");
    expect(org).not.toContain("applyNodeChanges");
    expect(org).toContain("changes.applyTo");
  });
});
