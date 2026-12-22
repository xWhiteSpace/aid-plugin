import {
  normalizeWorkspaceModel,
  type TabNode,
  type WorkspaceModelInput,
} from "react-resizable-panels";

type TabsetLike = {
  type: "tabset";
  id?: string;
  selectedId?: string;
  collapsible?: boolean;
  tabs: { id: string }[];
};

type SplitLike = {
  type: "split";
  children: Array<TabsetLike | SplitLike>;
};

type ModelLike = {
  root: TabsetLike | SplitLike;
  floating?: TabsetLike[];
};

/** One block in the Panels layout. The tab id is the pane id, so each block exists once. */
export const PANE_TITLES = {
  github: "GitHub",
  repository: "Repository",
  issues: "Issues",
  projects: "Projects",
  preview: "Preview",
  hierarchy: "Hierarchy",
  team: "AI Team",
  thread: "Digital thread",
  workspace: "Workspace",
  terminal: "Terminal",
  chat: "Chat",
} as const;

export type PaneId = keyof typeof PANE_TITLES;

export type PaneTabData = { pane: PaneId };

const CENTER_PANES: PaneId[] = ["projects", "issues", "repository", "preview", "thread", "workspace", "hierarchy", "team"];

export const WORKSPACE_STORAGE_KEY = "aid-ui-workspace-v1";

export function isPaneId(value: string): value is PaneId {
  return Object.prototype.hasOwnProperty.call(PANE_TITLES, value);
}

export function paneTab(id: PaneId): TabNode<PaneTabData> {
  return { id, title: PANE_TITLES[id], data: { pane: id } };
}

export function defaultWorkspaceModel(narrow: boolean): WorkspaceModelInput<PaneTabData> {
  return {
    version: 1,
    root: {
      type: "split",
      id: "split-root",
      orientation: narrow ? "vertical" : "horizontal",
      children: [
        {
          type: "tabset",
          id: "tabset-github",
          size: narrow ? "180px" : "240px",
          minWidth: "160px",
          minHeight: "120px",
          collapsible: true,
          selectedId: "github",
          tabs: [paneTab("github")],
        },
        {
          type: "tabset",
          id: "tabset-center",
          minWidth: "280px",
          minHeight: "200px",
          collapsible: true,
          selectedId: "projects",
          tabs: CENTER_PANES.map(paneTab),
        },
        {
          type: "tabset",
          id: "tabset-chat",
          size: narrow ? "220px" : "320px",
          minWidth: "240px",
          minHeight: "240px",
          collapsible: true,
          selectedId: "chat",
          tabs: [paneTab("chat")],
        },
      ],
    },
  };
}

function refreshPaneTab(tab: TabNode<PaneTabData>): TabNode<PaneTabData> | null {
  if (!isPaneId(tab.id)) return null;
  return paneTab(tab.id);
}

export function loadWorkspaceModel(
  raw: string | null,
  narrow: boolean,
): WorkspaceModelInput<PaneTabData> {
  if (raw) {
    try {
      const model = normalizeWorkspaceModel<PaneTabData>(JSON.parse(raw), {
        mapTab: refreshPaneTab,
      });
      if (model) return model;
    } catch {
      /* saved layout is not JSON */
    }
  }
  return defaultWorkspaceModel(narrow);
}

function visitTabsets(node: TabsetLike | SplitLike, visit: (tabset: TabsetLike) => void): void {
  if (node.type === "tabset") {
    visit(node);
    return;
  }
  node.children.forEach((child) => visitTabsets(child, visit));
}

export function eachTabset(model: ModelLike, visit: (tabset: TabsetLike) => void): void {
  visitTabsets(model.root, visit);
  model.floating?.forEach((tabset) => visit(tabset));
}

export function tabsetIdForPane(model: ModelLike, pane: PaneId): string | undefined {
  let found: string | undefined;
  eachTabset(model, (tabset) => {
    if (tabset.tabs.some((tab) => tab.id === pane)) found = tabset.id;
  });
  return found;
}

export function tabsetExists(model: ModelLike, tabsetId: string): boolean {
  let found = false;
  eachTabset(model, (tabset) => {
    if (tabset.id === tabsetId) found = true;
  });
  return found;
}
