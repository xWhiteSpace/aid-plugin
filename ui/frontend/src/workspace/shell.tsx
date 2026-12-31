import { createContext, useContext, type ReactNode } from "react";
import type { FlowCommand } from "../center/chartActions";
import type { ChatMode, ChatTag, ChatWork, Engineer, GitHubUser, Issue, OrgEdge, OrgNode, Project, Repo, WorkspaceGraph, WorkspaceNode } from "../types";
import type { WorkspaceViewId } from "./views";

export type ShellState = {
  loading: boolean;
  error: string | null;
  repos: Repo[];
  issues: Issue[];
  projects: Project[];
  engineers: Engineer[];
  org: OrgNode[];
  orgEdges: OrgEdge[];
  teamNodes: OrgNode[];
  teamEdges: OrgEdge[];
  lastFinished: Record<string, string>;
  chatWork: ChatWork | null;
  repoTick: number;
  owner: string;
  repo: string;
  currentRepo?: Repo;
  currentProject?: Project;
  currentIssue: Issue | null;
  selectedIssue: number | null;
  selectedPath: string | null;
  fileContent: string | null;
  fileError: string | null;
  fileLoading: boolean;
  selectedNode: string | null;
  selectedEngineer: string | null;
  mode: ChatMode;
  pendingRef: Issue | null;
  pendingCite: ChatTag | null;
  flowCommand: FlowCommand | null;
  flowTick: number;
  interactive: boolean;
  onInteractiveChange: (next: boolean) => void;
  savingOrg: boolean;
  dialog: "hire" | "edit" | "delete" | null;
  signedIn: boolean;
  user: GitHubUser | null;
  signingIn: boolean;
  signInCode: string | null;
  workspaceView: WorkspaceViewId;
  graphs: Record<string, WorkspaceGraph>;
  savingGraph: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onRetry: () => void;
  onSelectRepo: (owner: string, name: string) => void;
  onSelectFile: (path: string) => void;
  onSelectIssue: (issue: Issue) => void;
  onSelectProject: (id: string) => void;
  onInsertIssue: (issue: Issue) => void;
  onOpenIssue: (number: number) => void;
  onMode: (mode: ChatMode) => void;
  onPendingRefUsed: () => void;
  onTagCite: (label: string) => void;
  onPendingCiteUsed: () => void;
  onSelectNode: (id: string | null) => void;
  onSelectEngineer: (id: string | null) => void;
  onHire: () => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onCloseDialog: () => void;
  onHireSubmit: (payload: {
    id: string;
    name: string;
    description: string;
    instructionsOrg: string;
    instructionsOrgCustom: string;
    instructionsProj: string;
    instructionsTeam: string;
    instructionsExpertise: string;
    model: string;
  }) => Promise<void>;
  onEditSubmit: (id: string, payload: Partial<Engineer>) => Promise<void>;
  onDeleteSubmit: (id: string) => Promise<void>;
  onAttach: (issue: Issue, parentId: string) => void;
  onCommit: (nodes: OrgNode[]) => Promise<void>;
  onCommitTeam: (nodes: OrgNode[], edges?: OrgEdge[]) => Promise<void>;
  onWorkspaceView: (view: WorkspaceViewId) => void;
  onMoveGraph: (view: WorkspaceViewId, nodes: WorkspaceNode[]) => Promise<void>;
  onGraphs: (graphs: Record<string, WorkspaceGraph>) => void;
  onClearWork: () => void;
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
