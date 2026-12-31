import { PANE_TITLES, isPaneId, type PaneId } from "../workspace/panes";
import type { WorkspaceViewId } from "../workspace/views";

export type OpenPanelId =
  | "ai-team"
  | "hierarchy"
  | "conceptual"
  | "prototype"
  | "digital-twin"
  | "projects"
  | "issues"
  | "repository"
  | "preview"
  | "github"
  | "none";

export function openPanelFor(pane: PaneId | null | undefined, workspaceView: WorkspaceViewId): OpenPanelId {
  if (pane === "team") return "ai-team";
  if (pane === "hierarchy") return "hierarchy";
  if (pane === "workspace") return workspaceView;
  if (pane === "projects" || pane === "issues" || pane === "repository" || pane === "preview" || pane === "github") {
    return pane;
  }
  return "none";
}

export function paneFromTitle(title: string | null | undefined): PaneId | null {
  const wanted = (title || "").trim();
  for (const [id, label] of Object.entries(PANE_TITLES)) {
    if (label === wanted && isPaneId(id)) return id;
  }
  return null;
}

function isShown(el: HTMLElement): boolean {
  let node: HTMLElement | null = el;
  while (node) {
    if (node.hidden) return false;
    if (node.getAttribute("aria-hidden") === "true") return false;
    const style = typeof window !== "undefined" ? window.getComputedStyle(node) : null;
    if (style && (style.display === "none" || style.visibility === "hidden")) return false;
    node = node.parentElement;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 8 && rect.height > 8;
}

export function visibleCenterPane(root: ParentNode = document): PaneId | null {
  const sections = [...root.querySelectorAll<HTMLElement>("section.center")];
  for (const section of sections) {
    if (!isShown(section)) continue;
    const marked = section.getAttribute("data-pane");
    if (marked && isPaneId(marked) && marked !== "github") return marked;
    const pane = paneFromTitle(section.getAttribute("aria-label"));
    if (pane && pane !== "github") return pane;
  }
  return null;
}

export function resolveOpenPanel(
  fallback: string | undefined,
  workspaceView: WorkspaceViewId,
  root?: ParentNode,
): OpenPanelId {
  if (typeof document !== "undefined" || root) {
    const pane = visibleCenterPane(root ?? document);
    if (pane) return openPanelFor(pane, workspaceView);
  }
  const known: OpenPanelId[] = [
    "ai-team", "hierarchy", "conceptual", "prototype", "digital-twin",
    "projects", "issues", "repository", "preview", "github", "none",
  ];
  if (fallback && known.includes(fallback as OpenPanelId)) return fallback as OpenPanelId;
  return "none";
}
