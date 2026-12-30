import type {
  Engineer,
  HierarchyPayload,
  Issue,
  LeaderProfile,
  OrgEdge,
  OrgNode,
  Project,
  Repo,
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
  repos: () => fetch("/api/github/repos").then((r) => readJson<{ live: boolean; repos: Repo[] }>(r)),
  issues: (owner: string, repo: string) =>
    fetch(`/api/github/issues?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`).then(
      (r) => readJson<{ live: boolean; issues: Issue[] }>(r),
    ),
  projects: (owner: string, repo: string) =>
    fetch(`/api/github/projects?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`).then(
      (r) => readJson<{ live: boolean; projects: Project[] }>(r),
    ),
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
