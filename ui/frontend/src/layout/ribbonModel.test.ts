import { describe, expect, it } from "vitest";
import { RIBBON_TABS, commandsOnTab, tabForCommand } from "./ribbonModel";
import type { RibbonCommand } from "../types";

const ALL: RibbonCommand[] = [
  "repository",
  "issues",
  "projects",
  "preview",
  "chat",
  "plan",
  "team",
  "hire",
  "edit",
  "delete",
  "hierarchy",
  "thread",
  "workspace",
  "terminal",
];

describe("ribbon tabs", () => {
  it("separates each software onto its own tab", () => {
    expect(RIBBON_TABS.map((tab) => tab.label)).toEqual([
      "GitHub",
      "Cursor",
      "AI Team Manager",
    ]);
  });

  it("puts every command in exactly one section", () => {
    const seen = new Map<RibbonCommand, string>();
    for (const tab of RIBBON_TABS) {
      for (const section of tab.sections) {
        expect(section.commands.length).toBeGreaterThan(0);
        for (const id of section.commands) {
          expect(seen.has(id)).toBe(false);
          seen.set(id, tab.id);
        }
      }
    }
    expect([...seen.keys()].sort()).toEqual([...ALL].sort());
    for (const id of ALL) expect(tabForCommand(id)).toBe(seen.get(id));
  });

  it("keeps other software off the open tab", () => {
    expect(commandsOnTab("github")).toEqual(["repository", "issues", "projects", "preview", "thread", "workspace"]);
    expect(commandsOnTab("cursor")).toEqual(["chat", "plan", "terminal"]);
    expect(commandsOnTab("team")).toEqual(["team", "hire", "edit", "delete", "hierarchy"]);
    expect(commandsOnTab("github").some((id) => commandsOnTab("cursor").includes(id))).toBe(false);
    expect(commandsOnTab("github").some((id) => commandsOnTab("team").includes(id))).toBe(false);
  });

  it("splits AI Team Manager into sections", () => {
    const team = RIBBON_TABS.find((tab) => tab.id === "team");
    expect(team?.sections.map((section) => section.label)).toEqual([
      "AI Team",
      "Engineers",
      "Hierarchy",
    ]);
    expect(team?.sections[1].commands).toEqual(["hire", "edit", "delete"]);
  });
});
