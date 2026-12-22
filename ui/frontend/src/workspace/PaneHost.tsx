import { AiTeam } from "../center/AiTeam";
import { OrgChart } from "../center/OrgChart";
import { WorkspaceCanvas } from "../board/WorkspaceCanvas";
import { DigitalThread } from "../thread/DigitalThread";
import { PreviewPane } from "../center/PreviewPane";
import { ProjectsBoard } from "../center/ProjectsBoard";
import { IssuesView, RepoView } from "../center/RepoIssues";
import { ChatRail } from "../layout/ChatRail";
import { LeftNav } from "../layout/LeftNav";
import { TerminalPane } from "../terminal/TerminalPane";
import type { PaneId } from "./panes";
import { PANE_TITLES } from "./panes";
import { useShell } from "./shell";

function CenterPane({ pane }: { pane: Exclude<PaneId, "github" | "chat"> }) {
  const shell = useShell();
  const title = shell.stub ? `${PANE_TITLES[pane]} · Stub` : PANE_TITLES[pane];
  return (
    <section className="center" aria-label={title}>
      <div className="pane-head">
        <h1 className="center-title">{title}</h1>
      </div>
      {shell.loading && pane !== "terminal" ? (
        <div className="pane-loading">
          <div className="skeleton" />
          <div className="skeleton" />
          Loading GitHub…
        </div>
      ) : null}
      {!shell.loading && pane === "repository" ? <RepoView repo={shell.currentRepo} /> : null}
      {!shell.loading && pane === "issues" ? (
        <IssuesView
          issues={shell.issues}
          selected={shell.selectedIssue}
          onSelect={shell.onSelectIssue}
        />
      ) : null}
      {!shell.loading && pane === "projects" ? (
        <ProjectsBoard project={shell.currentProject} onOpenIssue={shell.onOpenIssue} />
      ) : null}
      {!shell.loading && pane === "preview" ? <PreviewPane issue={shell.currentIssue} /> : null}
      {!shell.loading && pane === "team" ? (
        <AiTeam
          engineers={shell.engineers}
          org={shell.org}
          selectedId={shell.selectedEngineer}
          onSelect={shell.onSelectEngineer}
          onHire={shell.onHire}
          onEdit={shell.onEdit}
          onDelete={shell.onDelete}
        />
      ) : null}
      {pane === "thread" ? <DigitalThread /> : null}
      {pane === "workspace" ? <WorkspaceCanvas /> : null}
      {pane === "terminal" ? <TerminalPane /> : null}
      {!shell.loading && pane === "hierarchy" ? (
        <OrgChart
          nodes={shell.org}
          engineers={shell.engineers}
          issues={shell.issues}
          selectedId={shell.selectedNode}
          onSelect={(id) => shell.onSelectNode(id)}
          onAttach={shell.onAttach}
          onCommit={shell.onCommit}
          saving={shell.savingOrg}
        />
      ) : null}
    </section>
  );
}

export function PaneHost({ pane }: { pane: PaneId }) {
  const shell = useShell();
  if (pane === "github") {
    return (
      <LeftNav
        repos={shell.repos}
        issues={shell.issues}
        projects={shell.projects}
        owner={shell.owner}
        repo={shell.repo}
        selectedIssue={shell.selectedIssue}
        loading={shell.loading}
        error={shell.error}
        onRetry={shell.onRetry}
        onSelectRepo={shell.onSelectRepo}
        onSelectIssue={shell.onSelectIssue}
        onSelectProject={shell.onSelectProject}
        onInsertIssue={shell.onInsertIssue}
      />
    );
  }
  if (pane === "chat") {
    return (
      <ChatRail
        mode={shell.mode}
        onMode={shell.onMode}
        engineers={shell.engineers}
        issues={shell.issues}
        selectedIssue={shell.selectedIssue}
        pendingRef={shell.pendingRef}
        onPendingRefUsed={shell.onPendingRefUsed}
      />
    );
  }
  return <CenterPane pane={pane} />;
}
