export const VMODEL_KINDS = ["USR", "REQ", "FNC", "CMP", "UNT", "TST"] as const;
export type VKind = (typeof VMODEL_KINDS)[number];

export type CenterView =
  | "workspace"
  | "repository"
  | "issues"
  | "projects"
  | "preview"
  | "hierarchy"
  | "team";

export type RibbonCommand =
  | "explorer"
  | "workspace"
  | "repository"
  | "issues"
  | "projects"
  | "preview"
  | "chat"
  | "plan"
  | "team"
  | "leaders"
  | "hire"
  | "edit"
  | "delete"
  | "hierarchy"
  | "edges"
  | "zoomIn"
  | "zoomOut"
  | "fitView"
  | "lock";

export type EdgeRelationship = "reports-to" | "owns-stage" | "produces" | "collaborates";

export type OrgEdge = {
  id: string;
  source: string;
  target: string;
  relationship: EdgeRelationship;
};

export type LeaderProfile = {
  id: string;
  name: string;
  picture: string;
  roleProfile: string;
  coreObjective: string;
  instructions: {
    org: string;
    orgCustom: string;
    project: string;
    team: string;
  };
  lifetime: {
    createdAt: string;
    updatedAt: string;
    active: boolean;
  };
  createdBy: string;
  responsibilities: string[];
  deliverables: string[];
  rank: number;
  reportsTo: string | null;
  stages: string[];
  promptFile?: string | null;
  source?: string;
  customized?: boolean;
};

export type HierarchyPayload = {
  nodes: OrgNode[];
  edges: OrgEdge[];
  source?: string;
  rankOrder?: string[];
};

export type AiTeamPayload = {
  nodes: OrgNode[];
  edges: OrgEdge[];
  source?: string;
  lastFinished?: Record<string, string>;
};

export type RunStatus = "running" | "done" | "error";

export type RunNode = {
  id: string;
  kind: "tool" | "file";
  label: string;
  tool: string;
  path: string;
  status: RunStatus;
  memberId: string;
  callId: string;
};

export type RunEdge = {
  id: string;
  source: string;
  target: string;
  kind: "spawn" | "read" | "write";
  status: RunStatus;
  callId: string;
};

export type ChatWork = {
  running: boolean;
  engineerId: string;
  task: string;
  tool: string;
  path: string;
  openPanel: string;
  callId: string;
  toolStatus: RunStatus | "";
  runStatus: RunStatus | "";
  nodes: RunNode[];
  edges: RunEdge[];
};

export type ChatMode = "chat" | "plan";

export type Engineer = {
  id: string;
  name: string;
  description: string;
  instructions: string;
  instructionsOrg?: string;
  instructionsOrgCustom?: string;
  instructionsProj?: string;
  instructionsTeam?: string;
  instructionsExpertise?: string;
  kinds: VKind[];
  source: "plugin" | "hired";
  readonly?: boolean;
  cloneOf?: string | null;
  nodeClass?: "AI Agent";
  idNumber?: string;
  picture?: string;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
  skills?: string[];
  tools?: string[];
  model?: string;
};

export type Issue = {
  id: number | string;
  number: number;
  title: string;
  state: string;
  body: string;
  labels: string[];
  kind?: VKind | null;
  url: string;
  stub?: boolean;
};

export type Repo = {
  id: number | string;
  fullName: string;
  owner: string;
  name: string;
  description: string;
  url: string;
  stub?: boolean;
};

export type RepoEntry = {
  name: string;
  path: string;
  type: "dir" | "file";
  size: number;
};

export type RepoFile = {
  name: string;
  path: string;
  content: string;
  truncated?: boolean;
  stub?: boolean;
};

export type ProjectItem = {
  id: string;
  title: string;
  issueNumber?: number | null;
  kind?: VKind | null;
  url?: string;
};

export type ProjectColumn = {
  name: string;
  items: ProjectItem[];
};

export type Project = {
  id: string;
  number: number;
  title: string;
  url: string;
  stub?: boolean;
  columns: ProjectColumn[];
};

export type OrgNode = {
  id: string;
  type: "department" | "role" | "deliverable" | "stage" | "artifact";
  label: string;
  parentId?: string | null;
  engineerId?: string | null;
  kinds?: VKind[];
  kind?: VKind;
  rank?: number;
  issueNumber?: number | null;
  issueTitle?: string;
  x?: number | null;
  y?: number | null;
};

export type GitHubUser = {
  login: string;
  name?: string;
  avatar?: string;
};

export type IssueComment = {
  id: number | string;
  author: string;
  body: string;
  createdAt: string;
};

export type StatusPayload = {
  github: "live" | "stub";
  agno: "live" | "stub";
  a2a: "live" | "stub";
  chat: "cursor-sdk" | "stub";
  model?: string | null;
  cursorSdk: boolean;
  cursorSignedIn?: boolean;
  controlPlanePro: boolean;
  jointjsPlus: boolean;
  repo: { owner: string; name: string };
  kinds: VKind[];
  version: string;
};

export type CursorModel = {
  id: string;
  name: string;
};

export type CursorModelsPayload = {
  signedIn: boolean;
  models: CursorModel[];
  error?: string;
};

export type ChatTag = {
  id: string;
  kind: "node" | "file" | "issue";
  label: string;
  issueNumber?: number;
  issueTitle?: string;
  issueKind?: VKind | null;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  tags?: ChatTag[];
  adapter?: string;
  speaker?: string;
};

export type WorkspaceNode = {
  id: string;
  type: string;
  label: string;
  detail?: string;
  conceptualPath?: string;
  changesProductCode?: boolean;
  x?: number | null;
  y?: number | null;
};

export type WorkspaceEdge = {
  id: string;
  source: string;
  target: string;
  label?: string;
};

export type WorkspaceGraph = {
  view: string;
  nodes: WorkspaceNode[];
  edges: WorkspaceEdge[];
  source?: string;
  savedAt?: string;
};

export type WorkspacePayload = {
  defaultView: string;
  views: string[];
  graphs: Record<string, WorkspaceGraph>;
};
