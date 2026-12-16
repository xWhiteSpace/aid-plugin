import { useCallback, useEffect, useMemo, useState } from "react";
import { AiTeam } from "./center/AiTeam";
import { OrgChart } from "./center/OrgChart";
import { PreviewPane } from "./center/PreviewPane";
import { ProjectsBoard } from "./center/ProjectsBoard";
import { IssuesView, RepoView } from "./center/RepoIssues";
import { EngineerDialog } from "./dialogs/EngineerDialog";
import { ChatRail } from "./layout/ChatRail";
import { LeftNav } from "./layout/LeftNav";
import { Ribbon } from "./layout/Ribbon";
import { api } from "./api";
import type {
  CenterView,
  ChatMode,
  Engineer,
  Issue,
  OrgNode,
  Project,
  Repo,
  RibbonCommand,
  StatusPayload,
  VKind,
} from "./types";

const VIEW_FROM_CMD: Partial<Record<RibbonCommand, CenterView>> = {
  repository: "repository",
  issues: "issues",
  projects: "projects",
  preview: "preview",
  team: "team",
  hierarchy: "hierarchy",
};

function titles(view: CenterView, stub: boolean): string {
  const label =
    view === "repository"
      ? "Repository"
      : view === "issues"
        ? "Issues"
        : view === "projects"
          ? "Projects"
          : view === "preview"
            ? "Preview"
            : view === "hierarchy"
              ? "Hierarchy"
              : "AI Team";
  return stub ? `${label} · Stub` : label;
}

export function App() {
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [command, setCommand] = useState<RibbonCommand>("projects");
  const [view, setView] = useState<CenterView>("projects");
  const [chatOpen, setChatOpen] = useState(true);
  const [mode, setMode] = useState<ChatMode>("chat");
  const [dialog, setDialog] = useState<"hire" | "edit" | "delete" | null>(null);
  const [repos, setRepos] = useState<Repo[]>([]);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [engineers, setEngineers] = useState<Engineer[]>([]);
  const [org, setOrg] = useState<OrgNode[]>([]);
  const [owner, setOwner] = useState("demo");
  const [repo, setRepo] = useState("aid-plugin");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [selectedIssue, setSelectedIssue] = useState<number | null>(null);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [selectedEngineer, setSelectedEngineer] = useState<string | null>(null);
  const [pendingRef, setPendingRef] = useState<Issue | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingOrg, setSavingOrg] = useState(false);

  const loadAll = useCallback(async (nextOwner: string, nextRepo: string) => {
    setLoading(true);
    setError(null);
    try {
      const [st, eng, repoList, issueList, projectList, orgList] = await Promise.all([
        api.status(),
        api.engineers(),
        api.repos(),
        api.issues(nextOwner, nextRepo),
        api.projects(nextOwner, nextRepo),
        api.org(nextOwner, nextRepo),
      ]);
      setStatus(st);
      setEngineers(eng.engineers);
      setRepos(repoList.repos);
      setIssues(issueList.issues);
      setProjects(projectList.projects);
      setOrg(orgList.nodes);
      setProjectId(projectList.projects[0]?.id || null);
      if (!repoList.repos.some((r) => r.owner === nextOwner && r.name === nextRepo) && repoList.repos[0]) {
        setOwner(repoList.repos[0].owner);
        setRepo(repoList.repos[0].name);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Load failed");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void api.status().then((st) => {
      setStatus(st);
      setOwner(st.repo.owner);
      setRepo(st.repo.name);
      void loadAll(st.repo.owner, st.repo.name);
    }).catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Status failed");
      setLoading(false);
    });
  }, [loadAll]);

  const currentRepo = repos.find((r) => r.owner === owner && r.name === repo) || repos[0];
  const currentProject = projects.find((p) => p.id === projectId) || projects[0];
  const currentIssue = issues.find((i) => i.number === selectedIssue) || null;
  const stub = status?.github === "stub";

  function onCommand(id: RibbonCommand) {
    setCommand(id);
    if (id === "chat") {
      setMode("chat");
      setChatOpen(true);
      return;
    }
    if (id === "plan") {
      setMode("plan");
      setChatOpen(true);
      return;
    }
    if (id === "hire" || id === "edit" || id === "delete") {
      setDialog(id);
      return;
    }
    const next = VIEW_FROM_CMD[id];
    if (next) setView(next);
  }

  async function refreshEngineers() {
    const eng = await api.engineers();
    setEngineers(eng.engineers);
    const orgList = await api.org(owner, repo);
    setOrg(orgList.nodes);
  }

  async function persistOrg(next: OrgNode[]) {
    setSavingOrg(true);
    try {
      const saved = await api.saveOrg(owner, repo, next);
      setOrg(saved.nodes);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not save hierarchy";
      setError(message);
      throw new Error(message);
    } finally {
      setSavingOrg(false);
    }
  }

  async function attachDeliverable(issue: Issue, parentId: string) {
    const kind = (issue.kind || "USR") as VKind;
    const node: OrgNode = {
      id: `del-${issue.number}`,
      type: "deliverable",
      label: issue.title,
      parentId,
      kind,
      issueNumber: issue.number,
      issueTitle: issue.title,
    };
    const next = [...org.filter((n) => n.id !== node.id), node];
    try {
      await persistOrg(next);
    } catch {
      // persistOrg already recorded the error
    }
  }

  const statusBits = useMemo(() => {
    if (!status) return "Loading…";
    return [
      `GitHub ${status.github}`,
      `Agno ${status.agno}`,
      `A2A ${status.a2a}`,
      `Chat ${status.chat}`,
      status.model ? `Model ${status.model}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
  }, [status]);

  return (
    <div className="shell">
      <Ribbon active={command} onCommand={onCommand} />
      <LeftNav
        repos={repos}
        issues={issues}
        projects={projects}
        owner={owner}
        repo={repo}
        selectedIssue={selectedIssue}
        loading={loading}
        error={error}
        onRetry={() => void loadAll(owner, repo)}
        onSelectRepo={(o, n) => {
          setOwner(o);
          setRepo(n);
          void loadAll(o, n);
          setView("repository");
          setCommand("repository");
        }}
        onSelectIssue={(issue) => {
          setSelectedIssue(issue.number);
          setView("issues");
          setCommand("issues");
        }}
        onSelectProject={(id) => {
          setProjectId(id);
          setView("projects");
          setCommand("projects");
        }}
        onInsertIssue={(issue) => {
          setPendingRef(issue);
          setChatOpen(true);
        }}
      />
      <main className="center" aria-label={titles(view, !!stub)}>
        <div className="pane-head">
          <h1 className="center-title">{titles(view, !!stub)}</h1>
        </div>
        {loading ? (
          <div className="pane-loading">
            <div className="skeleton" />
            <div className="skeleton" />
            Loading GitHub…
          </div>
        ) : null}
        {view === "repository" ? <RepoView repo={currentRepo} /> : null}
        {view === "issues" ? (
          <IssuesView
            issues={issues}
            selected={selectedIssue}
            onSelect={(issue) => setSelectedIssue(issue.number)}
          />
        ) : null}
        {view === "projects" ? (
          <ProjectsBoard
            project={currentProject}
            onOpenIssue={(num) => {
              setSelectedIssue(num);
              setView("issues");
              setCommand("issues");
            }}
          />
        ) : null}
        {view === "preview" ? <PreviewPane issue={currentIssue} /> : null}
        {view === "team" ? (
          <AiTeam
            engineers={engineers}
            org={org}
            selectedId={selectedEngineer}
            onSelect={setSelectedEngineer}
            onHire={() => setDialog("hire")}
            onEdit={(id) => {
              setSelectedEngineer(id);
              setDialog("edit");
            }}
            onDelete={(id) => {
              setSelectedEngineer(id);
              setDialog("delete");
            }}
          />
        ) : null}
        {view === "hierarchy" ? (
          <OrgChart
            nodes={org}
            engineers={engineers}
            issues={issues}
            selectedId={selectedNode}
            onSelect={setSelectedNode}
            onAttach={attachDeliverable}
            onCommit={persistOrg}
            saving={savingOrg}
          />
        ) : null}
      </main>
      <ChatRail
        open={chatOpen}
        mode={mode}
        onMode={setMode}
        engineers={engineers}
        issues={issues}
        selectedIssue={selectedIssue}
        pendingRef={pendingRef}
        onPendingRefUsed={() => setPendingRef(null)}
      />
      <footer className="status" role="status">
        <span>
          <b>A.I.D</b> {status?.version}
        </span>
        <span>{statusBits}</span>
        <span>No JointJS+ · No Control Plane Pro</span>
      </footer>
      <EngineerDialog
        mode={dialog}
        engineers={engineers}
        focusId={selectedEngineer}
        onClose={() => setDialog(null)}
        onHire={async (payload) => {
          await api.hire(payload);
          await refreshEngineers();
        }}
        onEdit={async (id, payload) => {
          await api.edit(id, payload);
          await refreshEngineers();
        }}
        onDelete={async (id) => {
          await api.remove(id);
          await refreshEngineers();
        }}
      />
    </div>
  );
}
