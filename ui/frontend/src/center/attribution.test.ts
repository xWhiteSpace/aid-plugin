import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("React Flow attribution", () => {
  it("leaves the React Flow label visible on Hierarchy and AI Team", () => {
    const canvas = readFileSync(new URL("../canvas/AidCanvas.tsx", import.meta.url), "utf8");
    const org = readFileSync(new URL("./OrgChart.tsx", import.meta.url), "utf8");
    const team = readFileSync(new URL("./AiTeam.tsx", import.meta.url), "utf8");
    const thread = readFileSync(new URL("../thread/DigitalThread.tsx", import.meta.url), "utf8");
    const workspace = readFileSync(new URL("../board/WorkspaceCanvas.tsx", import.meta.url), "utf8");
    expect(canvas).not.toContain("hideAttribution");
    expect(org).not.toContain("hideAttribution");
    expect(team).not.toContain("hideAttribution");
    expect(thread).not.toContain("hideAttribution");
    expect(workspace).not.toContain("hideAttribution");
    expect(canvas).not.toContain("proOptions");
    expect(org).not.toContain("proOptions");
    expect(team).not.toContain("proOptions");
    expect(thread).not.toContain("proOptions");
    expect(workspace).not.toContain("proOptions");
  });
});
