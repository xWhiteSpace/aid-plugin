import type {
  Engineer,
  Issue,
  OrgNode,
  Project,
  Repo,
  StatusPayload,
} from "./types";
import type { JsonCanvasFile } from "./board/jsonCanvas";
import type { TerminalStatus } from "./terminal/messages";
import type { LinkDraft, SaveWrite, ThreadPayload } from "./thread/types";

async function readJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const text = await res.text();
    try {
      const body = JSON.parse(text) as { detail?: unknown };
      if (typeof body.detail === "string") throw new Error(body.detail);
    } catch (err) {
      if (err instanceof Error && err.message !== text) throw err;
    }
    throw new Error(text || res.statusText);
  }
  return res.json() as Promise<T>;
}

let sessionToken: Promise<string> | null = null;

export function resetSessionToken(): void {
  sessionToken = null;
}

async function loadSessionToken(): Promise<string> {
  if (!sessionToken) {
    sessionToken = fetch("/api/session")
      .then((r) => readJson<{ token: string }>(r))
      .then((body) => body.token);
  }
  return sessionToken;
}

export function getSessionToken(): Promise<string> {
  return loadSessionToken();
}

async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const token = await loadSessionToken();
  const headers = new Headers(init.headers);
  headers.set("X-AID-Token", token);
  return fetch(input, { ...init, headers });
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
  status: () => apiFetch("/api/status").then((r) => readJson<StatusPayload>(r)),
  engineers: () =>
    apiFetch("/api/engineers").then((r) => readJson<{ engineers: Engineer[] }>(r)),
  hire: (body: Partial<Engineer> & { name: string }) =>
    apiFetch("/api/engineers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then((r) => readJson<Engineer>(r)),
  edit: (id: string, body: Partial<Engineer>) =>
    apiFetch(`/api/engineers/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then((r) => readJson<Engineer>(r)),
  remove: (id: string) =>
    apiFetch(`/api/engineers/${encodeURIComponent(id)}`, { method: "DELETE" }).then((r) =>
      readJson<{ ok: boolean }>(r),
    ),
  repos: () => apiFetch("/api/github/repos").then((r) => readJson<{ live: boolean; repos: Repo[] }>(r)),
  issues: (owner: string, repo: string) =>
    apiFetch(`/api/github/issues?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`).then(
      (r) => readJson<{ live: boolean; issues: Issue[] }>(r),
    ),
  projects: (owner: string, repo: string) =>
    apiFetch(`/api/github/projects?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`).then(
      (r) => readJson<{ live: boolean; projects: Project[] }>(r),
    ),
  org: (owner: string, repo: string) =>
    apiFetch(`/api/org?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`).then((r) =>
      readJson<{ live: boolean; nodes: OrgNode[]; source?: string }>(r),
    ),
  thread: () => apiFetch("/api/thread").then((r) => readJson<ThreadPayload>(r)),
  threadFlow: (start: string, hops = 6) =>
    apiFetch(`/api/thread/flow?start=${encodeURIComponent(start)}&hops=${hops}`).then((r) =>
      readJson<{ start: string; hops: number; upstream: string[]; downstream: string[]; lit: string[] }>(r),
    ),
  threadPreview: (drafts: LinkDraft[]) =>
    apiFetch("/api/thread/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ drafts }),
    }).then((r) => readJson<{ writes: SaveWrite[]; warnings: string[] }>(r)),
  threadSave: (drafts: LinkDraft[], by?: string) =>
    apiFetch("/api/thread/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ drafts, by }),
    }).then((r) => readJson<{ ok: boolean; writes: SaveWrite[]; warnings: string[] }>(r)),
  threadLinkTypes: () =>
    apiFetch("/api/thread/link-types").then((r) =>
      readJson<{ types: Array<Record<string, unknown>>; look: Record<string, unknown> }>(r),
    ),
  saveThreadLinkTypes: (body: { types: Array<Record<string, unknown>>; look: Record<string, unknown> }) =>
    apiFetch("/api/thread/link-types", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then((r) => readJson<{ ok: boolean; types: Array<Record<string, unknown>> }>(r)),
  canvases: () => apiFetch("/api/canvases").then((r) => readJson<{ canvases: string[] }>(r)),
  canvas: (name: string) =>
    apiFetch(`/api/canvases/${encodeURIComponent(name)}`).then((r) => readJson<JsonCanvasFile>(r)),
  saveCanvas: (name: string, body: JsonCanvasFile) =>
    apiFetch(`/api/canvases/${encodeURIComponent(name)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then((r) => readJson<JsonCanvasFile>(r)),
  saveOrg: (owner: string, repo: string, nodes: OrgNode[]) =>
    apiFetch(`/api/org?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nodes }),
    }).then((r) => readJson<{ live: boolean; nodes: OrgNode[] }>(r)),
  terminal: () => apiFetch("/api/terminal").then((r) => readJson<TerminalStatus>(r)),
  terminalEnable: () =>
    apiFetch("/api/terminal/enable", { method: "POST" }).then((r) => readJson<TerminalStatus>(r)),
  terminalDisable: () =>
    apiFetch("/api/terminal/disable", { method: "POST" }).then((r) => readJson<TerminalStatus>(r)),
  chat: (body: {
    message: string;
    mode: "chat" | "plan";
    agentId?: string;
    model?: string;
    issueRefs: Array<{ number: number; title: string; kind?: string | null }>;
  }) =>
    apiFetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then((r) => readJson<{ content: string; adapter: string; engineerId: string }>(r)),
  agentCard: (id: string) =>
    apiFetch(`/a2a/agents/${encodeURIComponent(id)}/.well-known/agent-card.json`).then((r) =>
      readJson<Record<string, unknown>>(r),
    ),
};
