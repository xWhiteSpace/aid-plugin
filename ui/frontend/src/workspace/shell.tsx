import { createContext, useContext, type ReactNode } from "react";
import type { ChatMode, Engineer, Issue, OrgNode, Project, Repo, WorkspaceGraph, WorkspaceNode } from "../types";
import type { WorkspaceViewId } from "./views";

export type ShellState = {
  stub: boolean;
  loading: boolean;
  error: string | null;
  repos: Repo[];
  issues: Issue[];
  projects: Project[];
  engineers: Engineer[];
  org: OrgNode[];
  owner: string;
  repo: string;
  currentRepo?: Repo;
  currentProject?: Project;
  currentIssue: Issue | null;
  selectedIssue: number | null;
  selectedNode: string | null;
  selectedEngineer: string | null;
  mode: ChatMode;
  pendingRef: Issue | null;
  savingOrg: boolean;
  workspaceView: WorkspaceViewId;
  graphs: Record<string, WorkspaceGraph>;
  savingGraph: boolean;
  onRetry: () => void;
  onSelectRepo: (owner: string, name: string) => void;
  onSelectIssue: (issue: Issue) => void;
  onSelectProject: (id: string) => void;
  onInsertIssue: (issue: Issue) => void;
  onOpenIssue: (number: number) => void;
  onMode: (mode: ChatMode) => void;
  onPendingRefUsed: () => void;
  onSelectNode: (id: string | null) => void;
  onSelectEngineer: (id: string | null) => void;
  onHire: () => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onAttach: (issue: Issue, parentId: string) => void;
  onCommit: (nodes: OrgNode[]) => Promise<void>;
  onWorkspaceView: (view: WorkspaceViewId) => void;
  onMoveGraph: (view: WorkspaceViewId, nodes: WorkspaceNode[]) => Promise<void>;
  onGraphs: (graphs: Record<string, WorkspaceGraph>) => void;
};

const ShellContext = createContext<ShellState | null>(null);

export function ShellProvider({ value, children }: { value: ShellState; children: ReactNode }) {
  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

export function useShell(): ShellState {
  const value = useContext(ShellContext);
  if (!value) throw new Error("Panel rendered outside the shell");
  return value;
}
