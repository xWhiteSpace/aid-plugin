import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Ribbon } from "./layout/Ribbon";
import { api } from "./api";
import { LeaderSettings } from "./settings/LeaderSettings";
import { leaderSettingsView, type LeaderSettingsView } from "./settings/leaderSettingsView";
import { ISSUE_REFRESH_MS, sameIssuePayload } from "./org/chartRefresh";
import type {
  ChatMode,
  Engineer,
  HierarchyPayload,
  Issue,
  LeaderProfile,
  OrgEdge,
  OrgNode,
  Project,
  AiTeamPayload,
  ChatTag,
  ChatWork,
  GitHubUser,
  Repo,
  RibbonCommand,
  StatusPayload,
  VKind,
  WorkspaceGraph,
  WorkspaceNode,
} from "./types";
import { ChatRail } from "./layout/ChatRail";
import { AidWorkspace, type WorkspaceHandle } from "./workspace/AidWorkspace";
import type { PaneId } from "./workspace/panes";
import { ShellProvider, type ShellState } from "./workspace/shell";
import type { FlowCommand } from "./center/chartActions";
import { DEFAULT_WORKSPACE_VIEW, type WorkspaceViewId } from "./workspace/views";
import { openPanelFor } from "./chat/openPanel";

function paneForCommand(id: RibbonCommand): PaneId | null {
  if (id === "explorer") return "github";
  if (id === "workspace") return "workspace";
  if (id === "chat" || id === "plan") return null;
  if (id === "hire" || id === "edit" || id === "delete") return "team";
  if (id === "zoomIn" || id === "zoomOut" || id === "fitView" || id === "lock") return null;
  if (id === "leaders" || id === "edges") return null;
  return id;
}

export function App() {
  const workspaceRef = useRef<WorkspaceHandle>(null);
  const dialogOpener = useRef<HTMLElement | null>(null);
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
  const [orgEdges, setOrgEdges] = useState<OrgEdge[]>([]);
  const [teamNodes, setTeamNodes] = useState<OrgNode[]>([]);
  const [teamEdges, setTeamEdges] = useState<OrgEdge[]>([]);
  const [lastFinished, setLastFinished] = useState<Record<string, string>>({});
  const [focusedPane, setFocusedPane] = useState<PaneId>("projects");
  const [chatWork, setChatWork] = useState<ChatWork | null>(null);
  const [repoTick, setRepoTick] = useState(0);
  const [owner, setOwner] = useState("demo");
  const [repo, setRepo] = useState("aid-plugin");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [selectedIssue, setSelectedIssue] = useState<number | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [selectedEngineer, setSelectedEngineer] = useState<string | null>(null);
  const [pendingRef, setPendingRef] = useState<Issue | null>(null);
  const [pendingCite, setPendingCite] = useState<ChatTag | null>(null);
  const [flowCommand, setFlowCommand] = useState<FlowCommand | null>(null);
  const [flowTick, setFlowTick] = useState(0);
  const [chatTick, setChatTick] = useState(0);
  const [interactive, setInteractive] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingOrg, setSavingOrg] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [user, setUser] = useState<GitHubUser | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [signInCode, setSignInCode] = useState<string | null>(null);
  const [workspaceView, setWorkspaceView] = useState<WorkspaceViewId>(DEFAULT_WORKSPACE_VIEW);
  const [graphs, setGraphs] = useState<Record<string, WorkspaceGraph>>({});
  const [savingGraph, setSavingGraph] = useState(false);

  const loadAll = useCallback(async (nextOwner: string, nextRepo: string) => {
    setLoading(true);
    setError(null);
    try {
      const [st, eng, session, profileList, tree, repoList, issueList, projectList, team, workspace] = await Promise.all([
        api.status(),
        api.engineers(),
        api.session(),
        api.profiles(),
        api.hierarchy(),
        api.repos(),
        api.issues(nextOwner, nextRepo),
        api.projects(nextOwner, nextRepo),
        api.aiTeam(),
        api.workspace(),
      ]);
      setStatus(st);
      setEngineers(eng.engineers);
      setSignedIn(session.signedIn);
      setUser(session.user);
      setProfiles(profileList.profiles);
      setHierarchy(tree);
      setRepos(repoList.repos);
      setIssues(issueList.issues);
      setProjects(projectList.projects);
      setOrg(tree.nodes);
      setOrgEdges(tree.edges || []);
      setTeamNodes(team.nodes);
      setTeamEdges(team.edges || []);
      setLastFinished(team.lastFinished || {});
      setGraphs(workspace.graphs);
      setProjectId((current) => (
        projectList.projects.some((item) => item.id === current) ? current : (projectList.projects[0]?.id || null)
      ));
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

  useEffect(() => {
    if (!selectedPath) {
      setFileContent(null);
      setFileError(null);
      setFileLoading(false);
      return;
    }
    let cancelled = false;
    setFileLoading(true);
    setFileError(null);
    void api.file(owner, repo, selectedPath).then(
      (payload) => {
        if (cancelled) return;
        setFileContent(payload.truncated ? `${payload.content}\n\n[truncated]` : payload.content);
        setFileLoading(false);
      },
      (err: unknown) => {
        if (cancelled) return;
        setFileContent(null);
        setFileError(err instanceof Error ? err.message : "Could not read file");
        setFileLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [owner, repo, selectedPath]);

  const focus = useCallback((pane: PaneId) => {
    workspaceRef.current?.openPane(pane);
  }, []);

  function onCommand(id: RibbonCommand) {
    if (id === "zoomIn" || id === "zoomOut" || id === "fitView" || id === "lock") {
      if (id === "lock") setInteractive((current) => !current);
      else {
        setFlowCommand(id);
        setFlowTick((tick) => tick + 1);
      }
      if (command !== "hierarchy" && command !== "team") {
        setCommand("team");
        focus("team");
      }
      return;
    }
    setCommand(id);
    if (id === "chat" || id === "plan") {
      setMode(id);
      setCommand(id);
      setChatTick((tick) => tick + 1);
      return;
    }
    if (id === "hire" || id === "edit" || id === "delete") {
      dialogOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setDialog(id);
    }
    const settings = leaderSettingsView(id);
    if (settings) {
      setSettingsView(settings);
      return;
    }
    const pane = paneForCommand(id);
    if (pane) focus(pane);
  }

  function onPaneFocused(pane: PaneId) {
    if (pane !== "github") setFocusedPane(pane);
    if (pane === "github") {
      setCommand("explorer");
      return;
    }
    setCommand(pane as RibbonCommand);
  }

  const refreshEngineers = useCallback(async () => {
    const eng = await api.engineers();
    setEngineers(eng.engineers);
    const tree = await api.hierarchy();
    setHierarchy(tree);
    setOrg(tree.nodes);
    setOrgEdges(tree.edges || []);
    const team = await api.aiTeam();
    setTeamNodes(team.nodes);
    setTeamEdges(team.edges || []);
    setLastFinished(team.lastFinished || {});
  }, []);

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
    setOrg(next);
    try {
      const saved = await api.saveHierarchy(next);
      const kept = new Map(next.map((node) => [node.id, node]));
      setOrg(saved.nodes.map((node) => {
        const local = kept.get(node.id);
        if (!local) return node;
        return {
          ...node,
          x: typeof node.x === "number" ? node.x : local.x,
          y: typeof node.y === "number" ? node.y : local.y,
        };
      }));
      setOrgEdges(saved.edges || []);
      setHierarchy(saved);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not save hierarchy";
      setError(message);
      throw new Error(message);
    } finally {
      setSavingOrg(false);
    }
  }, []);

  const persistTeam = useCallback(async (next: OrgNode[], edges?: OrgEdge[]) => {
    setSavingOrg(true);
    setTeamNodes(next);
    try {
      const saved = await api.saveAiTeam(next, edges || teamEdges);
      const kept = new Map(next.map((node) => [node.id, node]));
      setTeamNodes(saved.nodes.map((node) => {
        const local = kept.get(node.id);
        if (!local) return node;
        return {
          ...node,
          x: typeof node.x === "number" ? node.x : local.x,
          y: typeof node.y === "number" ? node.y : local.y,
        };
      }));
      setTeamEdges(saved.edges || []);
      setLastFinished(saved.lastFinished || {});
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not save AI Team";
      setError(message);
      throw new Error(message);
    } finally {
      setSavingOrg(false);
    }
  }, [teamEdges]);

  const applyAiTeam = useCallback((team: AiTeamPayload) => {
    setTeamNodes(team.nodes);
    setTeamEdges(team.edges || []);
    setLastFinished(team.lastFinished || {});
  }, []);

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
    if (!status || loading) return "Loading GitHub…";
    return [
      signedIn ? `GitHub ${user?.login || "signed in"}` : "GitHub signed out",
      status.cursorSignedIn ? "Chat Cursor" : "Chat needs a Cursor API key",
    ]
      .filter(Boolean)
      .join(" · ");
  }, [status, loading, signedIn, user]);

  const shell = useMemo<ShellState>(() => ({
    loading,
    error,
    repos,
    issues,
    projects,
    engineers,
    org,
    orgEdges,
    teamNodes,
    teamEdges,
    lastFinished,
    chatWork,
    repoTick,
    owner,
    repo,
    currentRepo,
    currentProject,
    currentIssue,
    selectedIssue,
    selectedPath,
    fileContent,
    fileError,
    fileLoading,
    selectedNode,
    selectedEngineer,
    mode,
    pendingRef,
    pendingCite,
    flowCommand,
    flowTick,
    interactive,
    onInteractiveChange: setInteractive,
    savingOrg,
    dialog,
    signedIn,
    user,
    signingIn,
    signInCode,
    workspaceView,
    graphs,
    savingGraph,
    onSignIn: () => {
      setSigningIn(true);
      setSignInCode(null);
      void api.login().then(async (result) => {
        if (result.signedIn) {
          setSigningIn(false);
          await loadAll(owner, repo);
          return;
        }
        if (result.verificationUri) window.open(result.verificationUri, "_blank", "noopener");
        setSignInCode(result.userCode || null);
        const deviceCode = result.deviceCode || "";
        const interval = Math.max(5, result.interval || 5) * 1000;
        const started = Date.now();
        while (Date.now() - started < 10 * 60 * 1000) {
          await new Promise((resolve) => window.setTimeout(resolve, interval));
          const poll = await api.loginPoll(deviceCode);
          if (poll.signedIn) {
            setSignInCode(null);
            setSigningIn(false);
            await loadAll(owner, repo);
            return;
          }
        }
        setSigningIn(false);
        setError("GitHub sign-in timed out");
      }).catch((err: unknown) => {
        setSigningIn(false);
        setError(err instanceof Error ? err.message : "GitHub sign-in failed");
      });
    },
    onSignOut: () => {
      void api.logout().then(() => loadAll(owner, repo));
    },
    onRetry: () => void loadAll(owner, repo),
    onSelectRepo: (nextOwner, nextRepo) => {
      setOwner(nextOwner);
      setRepo(nextRepo);
      setSelectedPath(null);
      void loadAll(nextOwner, nextRepo);
      setCommand("repository");
      focus("repository");
    },
    onSelectFile: (path) => {
      setSelectedPath(path);
      setCommand("preview");
      focus("preview");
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
      setChatTick((tick) => tick + 1);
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
    onTagCite: (label) => {
      setPendingCite({ id: `node-${label}-${Date.now()}`, kind: "node", label });
      setChatTick((tick) => tick + 1);
    },
    onPendingCiteUsed: () => setPendingCite(null),
    onSelectNode: setSelectedNode,
    onSelectEngineer: setSelectedEngineer,
    onHire: () => {
      dialogOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setDialog("hire");
    },
    onEdit: (id) => {
      dialogOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setSelectedEngineer(id);
      setDialog("edit");
    },
    onDelete: (id) => {
      dialogOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setSelectedEngineer(id);
      setDialog("delete");
    },
    onCloseDialog: () => {
      setDialog(null);
      dialogOpener.current?.focus();
    },
    onHireSubmit: async (payload) => {
      await api.hire({ ...payload, createdBy: user?.login || user?.name || "person" });
      await refreshEngineers();
    },
    onEditSubmit: async (id, payload) => {
      await api.edit(id, payload);
      await refreshEngineers();
    },
    onDeleteSubmit: async (id) => {
      await api.remove(id);
      await refreshEngineers();
    },
    onAttach: (issue, parentId) => void attachDeliverable(issue, parentId),
    onCommit: persistOrg,
    onCommitTeam: persistTeam,
    onWorkspaceView: setWorkspaceView,
    onMoveGraph: persistGraphMove,
    onGraphs: setGraphs,
    onClearWork: () => setChatWork(null),
  }), [
    loading, error, repos, issues, projects, engineers, org, orgEdges, owner, repo, signedIn, user, signingIn, signInCode,
    currentRepo, currentProject, currentIssue, selectedIssue, selectedPath, fileContent, fileError, fileLoading, selectedNode, selectedEngineer,
    mode, pendingRef, pendingCite, flowCommand, flowTick, interactive, savingOrg, dialog, workspaceView, graphs, savingGraph,
    teamNodes, teamEdges, lastFinished, chatWork, repoTick,
    loadAll, focus, attachDeliverable, persistOrg, persistTeam, persistGraphMove, refreshEngineers,
  ]);

  return (
    <div className="shell">
      <Ribbon active={command} onCommand={onCommand} />
      <ShellProvider value={shell}>
        <AidWorkspace ref={workspaceRef} onPaneFocused={onPaneFocused} />
      </ShellProvider>
      <ChatRail
        mode={mode}
        onMode={(next) => {
          setMode(next);
          setCommand(next);
        }}
        engineers={engineers}
        issues={issues}
        pendingRef={pendingRef}
        pendingCite={pendingCite}
        onPendingRefUsed={() => setPendingRef(null)}
        onPendingCiteUsed={() => setPendingCite(null)}
        focusTick={chatTick}
        workspaceView={workspaceView}
        openPanel={openPanelFor(focusedPane, workspaceView)}
        onGraphs={setGraphs}
        onAiTeam={applyAiTeam}
        onHierarchy={(tree) => {
          setHierarchy(tree);
          setOrg(tree.nodes);
          setOrgEdges(tree.edges || []);
        }}
        onRepoChanged={() => {
          setRepoTick((tick) => tick + 1);
          void refreshEngineers();
          void refreshLeaders();
          if (!selectedPath) return;
          void api.file(owner, repo, selectedPath).then(
            (payload) => {
              setFileContent(payload.truncated ? `${payload.content}\n\n[truncated]` : payload.content);
              setFileError(null);
            },
            (err: unknown) => {
              setFileError(err instanceof Error ? err.message : "Could not read file");
            },
          );
        }}
        onWork={setChatWork}
      />
      <footer className="status" role="status">
        <span>
          <b>A.I.D</b> {status?.version}
        </span>
        <span>{statusBits}</span>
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
    </div>
  );
}
