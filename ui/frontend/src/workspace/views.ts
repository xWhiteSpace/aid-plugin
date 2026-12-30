export const WORKSPACE_VIEW_IDS = ["conceptual", "prototype", "digital-twin"] as const;

export type WorkspaceViewId = (typeof WORKSPACE_VIEW_IDS)[number];

export const DEFAULT_WORKSPACE_VIEW: WorkspaceViewId = "digital-twin";

export const WORKSPACE_VIEW_TITLES: Record<WorkspaceViewId, string> = {
  conceptual: "Conceptual",
  prototype: "Prototype",
  "digital-twin": "Digital Twin",
};

export const REMOVED_CHART_VIEWS = ["ai", "responsibility", "stage"] as const;

export function isWorkspaceViewId(value: string): value is WorkspaceViewId {
  return (WORKSPACE_VIEW_IDS as readonly string[]).includes(value);
}

export function workspaceViewTitle(id: WorkspaceViewId): string {
  return WORKSPACE_VIEW_TITLES[id];
}
