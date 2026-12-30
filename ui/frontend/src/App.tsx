import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EngineerDialog } from "./dialogs/EngineerDialog";
import { Ribbon } from "./layout/Ribbon";
import { api } from "./api";
import { LeaderSettings } from "./settings/LeaderSettings";
import { leaderSettingsView, type LeaderSettingsView } from "./settings/leaderSettings";
import { ISSUE_REFRESH_MS, sameIssuePayload } from "./org/chartRefresh";
import type {
  ChatMode,
  Engineer,
  HierarchyPayload,
  Issue,
  LeaderProfile,
  OrgNode,
  Project,
  Repo,
  RibbonCommand,
  StatusPayload,
  VKind,
  WorkspaceGraph,
  WorkspaceNode,
} from "./types";
import { AidWorkspace, type WorkspaceHandle } from "./workspace/AidWorkspace";
import type { PaneId } from "./workspace/panes";
import { ShellProvider, type ShellState } from "./workspace/shell";
import { DEFAULT_WORKSPACE_VIEW, type WorkspaceViewId } from "./workspace/views";

function paneForCommand(id: RibbonCommand): PaneId | null {
  if (id === "chat" || id === "plan") return "chat";
  if (id === "repository" || id === "issues" || id === "projects" || id === "preview") return id;
  return null;
}

export function App() {
  const workspaceRef = useRef<WorkspaceHandle>(null);
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [command, setCommand] = useState<RibbonCommand>("projects");
  const [mode, setMode] = useState<ChatMode>("chat");
  const [dialog, setDialog] = useState<"hire" | "edit" | "delete" | null>(null);
  const [repos, setRepos] = useState<Repo[]>([]);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [engineers, setEngineers] = useState<Engineer[]>([]);
  const [profiles, setProfiles] = useState<LeaderProfile[]>([]);
  const [hierarchy, setHierarchy] = useState<HierarchyPayload | null>(null);
  const [settingsView, setSettingsView] = useState<LeaderSettingsView | null>(null);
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
  const [workspaceView, setWorkspaceView] = useState<WorkspaceViewId>(DEFAULT_WORKSPACE_VIEW);
  const [graphs, setGraphs] = useState<Record<string, WorkspaceGraph>>({});
  const [savingGraph, setSavingGraph] = useState(false);

  const loadAll = useCallback(async (nextOwner: string, nextRepo: string) => {
    setLoading(true);
    setError(null);
    try {
      const [st, eng, profileList, tree, repoList, issueList, projectList, orgList, workspace] = await Promise.all([
        api.status(),
        api.engineers(),
        api.profiles(),
        api.hierarchy(),
        api.repos(),
        api.issues(nextOwner, nextRepo),
        api.projects(nextOwner, nextRepo),
        api.org(nextOwner, nextRepo),
        api.workspace(),
      ]);
      setStatus(st);
      setEngineers(eng.engineers);
      setProfiles(profileList.profiles);
      setHierarchy(tree);
      setRepos(repoList.repos);
      setIssues(issueList.issues);
      setProjects(projectList.projects);
      setOrg(orgList.nodes);
      setGraphs(workspace.graphs);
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

  useEffect(() => {
    if (loading) return;
    const timer = window.setInterval(() => {
      void api.issues(owner, repo).then((list) => {
        setIssues((current) => (sameIssuePayload(current, list.issues) ? current : list.issues));
      }).catch(() => {
        // Keep the last issue list. A failed poll must not rebuild the chart.
      });
    }, ISSUE_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [loading, owner, repo]);

  const currentRepo = repos.find((r) => r.owner === owner && r.name === repo) || repos[0];
  const currentProject = projects.find((p) => p.id === projectId) || projects[0];
  const currentIssue = issues.find((i) => i.number === selectedIssue) || null;
  const stub = status?.github === "stub";

  const focus = useCallback((pane: PaneId) => {
    workspaceRef.current?.openPane(pane);
  }, []);

  function onCommand(id: RibbonCommand) {
    setCommand(id);
    if (id === "chat") setMode("chat");
    if (id === "plan") setMode("plan");
    if (id === "hire" || id === "edit" || id === "delete") setDialog(id);
    const settings = leaderSettingsView(id);
    if (settings) {
      setSettingsView(settings);
      return;
    }
    const pane = paneForCommand(id);
    if (pane) focus(pane);
  }

  function onPaneFocused(pane: PaneId) {
    if (pane === "github") return;
    if (pane === "chat") {
      setCommand((current) => (current === "plan" ? "plan" : "chat"));
      return;
    }
    setCommand(pane as RibbonCommand);
  }

  async function refreshEngineers() {
    const eng = await api.engineers();
    setEngineers(eng.engineers);
    const orgList = await api.org(owner, repo);
    setOrg(orgList.nodes);
    const tree = await api.hierarchy();
    setHierarchy(tree);
  }

  async function refreshLeaders() {
    const [profileList, tree] = await Promise.all([api.profiles(), api.hierarchy()]);
    setProfiles(profileList.profiles);
    setHierarchy(tree);
  }

  const persistGraphMove = useCallback(async (view: WorkspaceViewId, nodes: WorkspaceNode[]) => {
    setSavingGraph(true);
    try {
      const saved = await api.saveWorkspacePositions(view, nodes);
      setGraphs((current) => ({ ...current, [view]: saved }));
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not save graph positions";
      setError(message);
      throw new Error(message);
    } finally {
      setSavingGraph(false);
    }
  }, []);

  const persistOrg = useCallback(async (next: OrgNode[]) => {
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
  }, [owner, repo]);

  const attachDeliverable = useCallback(async (issue: Issue, parentId: string) => {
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
  }, [org, persistOrg]);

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

  const shell = useMemo<ShellState>(() => ({
    stub: !!stub,
    loading,
    error,
    repos,
    issues,
    projects,
    engineers,
    org,
    owner,
    repo,
    currentRepo,
    currentProject,
    currentIssue,
    selectedIssue,
    selectedNode,
    selectedEngineer,
    mode,
    pendingRef,
    savingOrg,
    workspaceView,
    graphs,
    savingGraph,
    onRetry: () => void loadAll(owner, repo),
    onSelectRepo: (nextOwner, nextRepo) => {
      setOwner(nextOwner);
      setRepo(nextRepo);
      void loadAll(nextOwner, nextRepo);
      setCommand("repository");
      focus("repository");
    },
    onSelectIssue: (issue) => {
      setSelectedIssue(issue.number);
      setCommand("issues");
      focus("issues");
    },
    onSelectProject: (id) => {
      setProjectId(id);
      setCommand("projects");
      focus("projects");
    },
    onInsertIssue: (issue) => {
      setPendingRef(issue);
      setCommand((current) => (current === "plan" ? "plan" : "chat"));
      focus("chat");
    },
    onOpenIssue: (num) => {
      setSelectedIssue(num);
      setCommand("issues");
      focus("issues");
    },
    onMode: (next) => {
      setMode(next);
      setCommand(next);
    },
    onPendingRefUsed: () => setPendingRef(null),
    onSelectNode: setSelectedNode,
    onSelectEngineer: setSelectedEngineer,
    onHire: () => setDialog("hire"),
    onEdit: (id) => {
      setSelectedEngineer(id);
      setDialog("edit");
    },
    onDelete: (id) => {
      setSelectedEngineer(id);
      setDialog("delete");
    },
    onAttach: (issue, parentId) => void attachDeliverable(issue, parentId),
    onCommit: persistOrg,
    onWorkspaceView: setWorkspaceView,
    onMoveGraph: persistGraphMove,
    onGraphs: setGraphs,
  }), [
    stub, loading, error, repos, issues, projects, engineers, org, owner, repo,
    currentRepo, currentProject, currentIssue, selectedIssue, selectedNode, selectedEngineer,
    mode, pendingRef, savingOrg, workspaceView, graphs, savingGraph, loadAll, focus,
    attachDeliverable, persistOrg, persistGraphMove,
  ]);

  return (
    <div className="shell">
      <Ribbon active={command} onCommand={onCommand} />
      <ShellProvider value={shell}>
        <AidWorkspace ref={workspaceRef} onPaneFocused={onPaneFocused} />
      </ShellProvider>
      <footer className="status" role="status">
        <span>
          <b>A.I.D</b> {status?.version}
        </span>
        <span>{statusBits}</span>
        <span>Drag a tab onto an edge to split. Full fills the panels.</span>
        <button type="button" className="layout-reset" onClick={() => workspaceRef.current?.resetLayout()}>
          Reset layout
        </button>
      </footer>
      <LeaderSettings
        open={settingsView !== null}
        view={settingsView || "profiles"}
        profiles={profiles}
        hierarchy={hierarchy}
        onView={setSettingsView}
        onClose={() => setSettingsView(null)}
        onSave={async (id, patch) => {
          await api.saveProfile(id, patch);
          await refreshLeaders();
        }}
      />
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
