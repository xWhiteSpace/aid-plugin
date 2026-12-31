import type {
  CursorModelsPayload,
  Engineer,
  GitHubUser,
  HierarchyPayload,
  Issue,
  IssueComment,
  LeaderProfile,
  AiTeamPayload,
  OrgEdge,
  OrgNode,
  Project,
  Repo,
  RepoEntry,
  RepoFile,
  StatusPayload,
  WorkspaceGraph,
  WorkspaceNode,
  WorkspacePayload,
} from "./types";

async function readJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || res.statusText);
  }
  return res.json() as Promise<T>;
}

export function issueRef(issue: Pick<Issue, "number" | "title" | "kind">): string {
  return `#${issue.number} ${issue.title}`.trim();
}

export function parseIssueRefs(text: string): number[] {
  const nums = new Set<number>();
  const re = /#(\d+)/g;
  let match: RegExpExecArray | null = re.exec(text);
  while (match) {
    nums.add(Number(match[1]));
    match = re.exec(text);
  }
  return [...nums];
}

export const api = {
  status: () => fetch("/api/status").then((r) => readJson<StatusPayload>(r)),
  models: () => fetch("/api/models").then((r) => readJson<CursorModelsPayload>(r)),
  engineers: () =>
    fetch("/api/engineers").then((r) => readJson<{ engineers: Engineer[] }>(r)),
  profiles: () =>
    fetch("/api/profiles").then((r) => readJson<{ profiles: LeaderProfile[] }>(r)),
  saveProfile: (id: string, body: Partial<LeaderProfile>) =>
    fetch(`/api/profiles/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then((r) => readJson<LeaderProfile>(r)),
  hierarchy: () => fetch("/api/hierarchy").then((r) => readJson<HierarchyPayload>(r)),
  saveHierarchy: (nodes: OrgNode[], edges?: OrgEdge[]) =>
    fetch("/api/hierarchy", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nodes, edges }),
    }).then((r) => readJson<HierarchyPayload>(r)),
  aiTeam: () => fetch("/api/ai-team").then((r) => readJson<AiTeamPayload>(r)),
  saveAiTeam: (nodes: OrgNode[], edges?: OrgEdge[]) =>
    fetch("/api/ai-team", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nodes, edges }),
    }).then((r) => readJson<AiTeamPayload>(r)),
  hire: (body: Partial<Engineer> & { name: string }) =>
    fetch("/api/engineers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then((r) => readJson<Engineer>(r)),
  edit: (id: string, body: Partial<Engineer>) =>
    fetch(`/api/engineers/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then((r) => readJson<Engineer>(r)),
  remove: (id: string) =>
    fetch(`/api/engineers/${encodeURIComponent(id)}`, { method: "DELETE" }).then((r) =>
      readJson<{ ok: boolean }>(r),
    ),
  session: () => fetch("/api/github/session").then((r) => readJson<{ signedIn: boolean; user: GitHubUser | null }>(r)),
  login: () =>
    fetch("/api/github/login", { method: "POST" }).then((r) =>
      readJson<{
        signedIn: boolean;
        user?: GitHubUser | null;
        deviceCode?: string;
        userCode?: string;
        verificationUri?: string;
        interval?: number;
      }>(r),
    ),
  loginPoll: (deviceCode: string) =>
    fetch("/api/github/login/poll", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceCode }),
    }).then((r) => readJson<{ signedIn: boolean; pending?: boolean; user?: GitHubUser | null }>(r)),
  logout: () => fetch("/api/github/logout", { method: "POST" }).then((r) => readJson<{ signedIn: boolean }>(r)),
  repos: () => fetch("/api/github/repos").then((r) => readJson<{ live: boolean; repos: Repo[] }>(r)),
  issues: (owner: string, repo: string) =>
    fetch(`/api/github/issues?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`).then(
      (r) => readJson<{ live: boolean; issues: Issue[] }>(r),
    ),
  comments: (owner: string, repo: string, number: number) =>
    fetch(
      `/api/github/issues/${number}/comments?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`,
    ).then((r) => readJson<{ comments: IssueComment[] }>(r)),
  projects: (owner: string, repo: string) =>
    fetch(`/api/github/projects?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`).then(
      (r) => readJson<{ live: boolean; projects: Project[] }>(r),
    ),
  contents: (owner: string, repo: string, path = "") =>
    fetch(
      `/api/github/contents?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}&path=${encodeURIComponent(path)}`,
    ).then((r) => readJson<{ live: boolean; entries: RepoEntry[] }>(r)),
  file: (owner: string, repo: string, path: string) =>
    fetch(
      `/api/github/file?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}&path=${encodeURIComponent(path)}`,
    ).then((r) => readJson<RepoFile>(r)),
  rawUrl: (owner: string, repo: string, path: string) =>
    `/api/github/raw?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}&path=${encodeURIComponent(path)}`,
  org: (owner: string, repo: string) =>
    fetch(`/api/org?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`).then((r) =>
      readJson<{ live: boolean; nodes: OrgNode[]; edges?: OrgEdge[]; source?: string }>(r),
    ),
  saveOrg: (owner: string, repo: string, nodes: OrgNode[], edges?: OrgEdge[]) =>
    fetch(`/api/org?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nodes, edges }),
    }).then((r) => readJson<{ live: boolean; nodes: OrgNode[]; edges?: OrgEdge[] }>(r)),
  chat: (body: {
    message: string;
    mode: "chat" | "plan";
    agentId?: string;
    model?: string;
    issueRefs: Array<{ number: number; title: string; kind?: string | null }>;
    workspaceView?: string;
    openPanel?: string;
  }) =>
    fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then((r) =>
      readJson<{
        content: string;
        adapter: string;
        engineerId: string;
        workspace?: { view: string; graph: WorkspaceGraph; graphs: Record<string, WorkspaceGraph> };
      }>(r),
    ),
  chatStart: (body: {
    message: string;
    mode: "chat" | "plan";
    agentId?: string;
    model?: string;
    issueRefs: Array<{ number: number; title: string; kind?: string | null }>;
    workspaceView?: string;
    openPanel?: string;
  }) =>
    fetch("/api/chat/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then((r) => readJson<{ id: string; openPanel: string; engineerId: string }>(r)),
  chatStop: (runId: string) =>
    fetch(`/api/chat/runs/${encodeURIComponent(runId)}/stop`, { method: "POST" }).then((r) =>
      readJson<{ ok: boolean }>(r),
    ),
  chatEventsUrl: (runId: string) => `/api/chat/runs/${encodeURIComponent(runId)}/events`,
  workspace: () => fetch("/api/workspace").then((r) => readJson<WorkspacePayload>(r)),
  workspaceGraph: (view: string) =>
    fetch(`/api/workspace/${encodeURIComponent(view)}`).then((r) => readJson<WorkspaceGraph>(r)),
  saveWorkspacePositions: (view: string, nodes: WorkspaceNode[]) =>
    fetch(`/api/workspace/${encodeURIComponent(view)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nodes }),
    }).then((r) => readJson<WorkspaceGraph>(r)),
  agentCard: (id: string) =>
    fetch(`/a2a/agents/${encodeURIComponent(id)}/.well-known/agent-card.json`).then((r) =>
      readJson<Record<string, unknown>>(r),
    ),
};
