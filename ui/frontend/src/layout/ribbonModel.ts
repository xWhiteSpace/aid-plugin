import type { RibbonCommand } from "../types";

/** Office ribbon: one tab per software, groups (sections) only for that tab. */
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
      { id: "repository", label: "Repository", commands: ["repository"] },
      { id: "issues", label: "Issues", commands: ["issues"] },
      { id: "projects", label: "Projects", commands: ["projects"] },
      { id: "preview", label: "Preview", commands: ["preview"] },
      { id: "thread", label: "Thread", commands: ["thread"] },
      { id: "workspace", label: "Workspace", commands: ["workspace"] },
    ],
  },
  {
    id: "cursor",
    label: "Cursor",
    sections: [
      { id: "chat", label: "Chat", commands: ["chat"] },
      { id: "plan", label: "Plan", commands: ["plan"] },
      { id: "terminal", label: "Terminal", commands: ["terminal"] },
    ],
  },
  {
    id: "team",
    label: "AI Team Manager",
    sections: [
      { id: "team", label: "AI Team", commands: ["team"] },
      { id: "engineers", label: "Engineers", commands: ["hire", "edit", "delete"] },
      { id: "hierarchy", label: "Hierarchy", commands: ["hierarchy"] },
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
