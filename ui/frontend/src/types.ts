export const VMODEL_KINDS = ["USR", "REQ", "FNC", "CMP", "UNT", "TST"] as const;
export type VKind = (typeof VMODEL_KINDS)[number];

export type CenterView =
  | "repository"
  | "issues"
  | "projects"
  | "preview"
  | "hierarchy"
  | "team";

export type RibbonCommand =
  | "explorer"
  | "repository"
  | "issues"
  | "projects"
  | "preview"
  | "chat"
  | "plan"
  | "team"
  | "hire"
  | "edit"
  | "delete"
  | "hierarchy"
  | "zoomIn"
  | "zoomOut"
  | "fitView"
  | "lock";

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
  type: "department" | "role" | "deliverable";
  label: string;
  parentId?: string | null;
  engineerId?: string | null;
  kinds?: VKind[];
  kind?: VKind;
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
