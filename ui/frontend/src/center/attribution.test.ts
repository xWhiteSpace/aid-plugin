import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("React Flow attribution", () => {
  it("leaves the React Flow label visible on Hierarchy and AI Team", () => {
    const org = readFileSync(new URL("./OrgChart.tsx", import.meta.url), "utf8");
    const team = readFileSync(new URL("./AiTeam.tsx", import.meta.url), "utf8");
    expect(org).not.toContain("hideAttribution");
    expect(team).not.toContain("hideAttribution");
    expect(org).not.toContain("proOptions");
    expect(team).not.toContain("proOptions");
  });
});
