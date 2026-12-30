import { describe, expect, it } from "vitest";
import { RIBBON_TABS, commandsOnTab } from "../layout/ribbonModel";
import { leaderSettingsView, opensLeaderSettings } from "./leaderSettingsView";

describe("AI Team Manager leader settings", () => {
  it("opens leader profiles, hierarchy, and typed edges from the ribbon", () => {
    const team = RIBBON_TABS.find((tab) => tab.id === "team");
    expect(team?.label).toBe("AI Team Manager");
    expect(commandsOnTab("team")).toEqual(["team", "hierarchy", "leaders", "edges", "zoomIn", "zoomOut", "fitView", "lock", "hire", "edit", "delete"]);
    expect(leaderSettingsView("leaders")).toBe("profiles");
    expect(leaderSettingsView("hierarchy")).toBeNull();
    expect(leaderSettingsView("edges")).toBe("edges");
    expect(opensLeaderSettings("leaders")).toBe(true);
    expect(opensLeaderSettings("hierarchy")).toBe(false);
    expect(opensLeaderSettings("edges")).toBe(true);
  });

  it("does not open leader settings from GitHub or Cursor commands", () => {
    expect(opensLeaderSettings("projects")).toBe(false);
    expect(opensLeaderSettings("chat")).toBe(false);
    expect(opensLeaderSettings("hire")).toBe(false);
    expect(leaderSettingsView("repository")).toBeNull();
  });
});
