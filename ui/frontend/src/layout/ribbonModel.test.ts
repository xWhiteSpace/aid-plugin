import { describe, expect, it } from "vitest";
import { RIBBON_TABS, commandsOnTab, tabForCommand } from "./ribbonModel";
import type { RibbonCommand } from "../types";

const ALL: RibbonCommand[] = [
  "explorer",
  "workspace",
  "repository",
  "issues",
  "projects",
  "preview",
  "chat",
  "plan",
  "team",
  "leaders",
  "hire",
  "edit",
  "delete",
  "hierarchy",
  "edges",
  "zoomIn",
  "zoomOut",
  "fitView",
  "lock",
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
    expect(commandsOnTab("github")).toEqual(["explorer", "workspace", "repository", "issues", "projects", "preview"]);
    expect(commandsOnTab("cursor")).toEqual(["chat", "plan"]);
    expect(commandsOnTab("team")).toEqual(["team", "hierarchy", "leaders", "edges", "zoomIn", "zoomOut", "fitView", "lock", "hire", "edit", "delete"]);
    expect(commandsOnTab("github").some((id) => commandsOnTab("cursor").includes(id))).toBe(false);
    expect(commandsOnTab("github").some((id) => commandsOnTab("team").includes(id))).toBe(false);
  });

  it("clusters related commands into ribbon groups", () => {
    expect(RIBBON_TABS.map((tab) => tab.sections.map((section) => [section.label, section.commands]))).toEqual([
      [["Views", ["explorer", "workspace", "repository", "issues", "projects", "preview"]]],
      [["Chat", ["chat", "plan"]]],
      [
        ["Team", ["team", "hierarchy"]],
        ["Leaders", ["leaders", "edges"]],
        ["Flow", ["zoomIn", "zoomOut", "fitView", "lock"]],
        ["Engineers", ["hire", "edit", "delete"]],
      ],
    ]);
    for (const tab of RIBBON_TABS) {
      for (const section of tab.sections) {
        expect(section.commands.length).toBeGreaterThan(1);
      }
    }
  });
});
