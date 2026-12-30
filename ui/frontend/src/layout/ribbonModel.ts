import type { RibbonCommand } from "../types";

/** Microsoft-style ribbon: one tab per software, groups (sections) only for that tab. */
export type RibbonTabId = "github" | "cursor" | "team";

export type RibbonSection = {
  id: string;
  label: string;
  commands: RibbonCommand[];
};

export type RibbonTab = {
  id: RibbonTabId;
  label: string;
  sections: RibbonSection[];
};

export const RIBBON_TABS: RibbonTab[] = [
  {
    id: "github",
    label: "GitHub",
    sections: [
      { id: "views", label: "Views", commands: ["explorer", "workspace", "repository", "issues", "projects", "preview"] },
    ],
  },
  {
    id: "cursor",
    label: "Cursor",
    sections: [
      { id: "chat", label: "Chat", commands: ["chat", "plan"] },
    ],
  },
  {
    id: "team",
    label: "AI Team Manager",
    sections: [
      { id: "team", label: "Team", commands: ["team", "hierarchy"] },
      { id: "leaders", label: "Leaders", commands: ["leaders", "edges"] },
      { id: "flow", label: "Flow", commands: ["zoomIn", "zoomOut", "fitView", "lock"] },
      { id: "engineers", label: "Engineers", commands: ["hire", "edit", "delete"] },
    ],
  },
];

export function commandsOnTab(id: RibbonTabId): RibbonCommand[] {
  const tab = RIBBON_TABS.find((item) => item.id === id);
  if (!tab) return [];
  return tab.sections.flatMap((section) => section.commands);
}

export function tabForCommand(id: RibbonCommand): RibbonTabId {
  for (const tab of RIBBON_TABS) {
    if (commandsOnTab(tab.id).includes(id)) return tab.id;
  }
  return "github";
}
