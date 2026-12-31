import { AiTeam } from "../center/AiTeam";
import { DevWorkspace } from "../center/DevWorkspace";
import { OrgChart } from "../center/OrgChart";
import { PreviewPane } from "../center/PreviewPane";
import { ProjectsBoard } from "../center/ProjectsBoard";
import { IssuesView, RepoView } from "../center/RepoIssues";
import { EngineerDialog } from "../dialogs/EngineerDialog";
import { LeftNav } from "../layout/LeftNav";
import type { PaneId } from "./panes";
import { PANE_TITLES } from "./panes";
import { useShell } from "./shell";

function workBanner(shell: ReturnType<typeof useShell>): string {
  const work = shell.chatWork;
  if (!work) return "";
  const who = shell.engineers.find((row) => row.id === work.engineerId)?.name || (work.engineerId === "aid" ? "A.I.D" : work.engineerId);
  const status = work.running ? "Running" : work.runStatus === "error" ? "Error" : work.runStatus === "done" ? "Done" : "";
  return [who, work.tool || (work.running ? "Working" : ""), work.path, status].filter(Boolean).join(" · ");
}

function CenterPane({ pane }: { pane: Exclude<PaneId, "github"> }) {
  const shell = useShell();
  const title = PANE_TITLES[pane];
  const banner = workBanner(shell);
  return (
    <section className={`center${shell.chatWork?.running ? " is-working" : ""}`} aria-label={title} data-pane={pane}>
      {banner ? (
        <p className="chart-working-banner" role="status">
          {banner}
          {!shell.chatWork?.running ? (
            <button type="button" className="chart-working-clear" onClick={shell.onClearWork}>
              Clear
            </button>
          ) : null}
        </p>
      ) : null}
      {shell.loading ? (
        <div className="pane-loading">
          <div className="skeleton" />
          <div className="skeleton" />
          Loading GitHub…
        </div>
      ) : null}
      {!shell.loading && pane === "repository" ? (
        <RepoView
          repo={shell.currentRepo}
          repos={shell.repos}
          owner={shell.owner}
          name={shell.repo}
          issueCount={shell.issues.length}
          projectCount={shell.projects.length}
          signedIn={shell.signedIn}
          user={shell.user}
          signingIn={shell.signingIn}
          signInCode={shell.signInCode}
          onSignIn={shell.onSignIn}
          onSignOut={shell.onSignOut}
          onSelectRepo={shell.onSelectRepo}
        />
      ) : null}
      {!shell.loading && pane === "issues" ? (
        <IssuesView
          issues={shell.issues}
          selected={shell.selectedIssue}
          owner={shell.owner}
          repo={shell.repo}
          onSelect={shell.onSelectIssue}
        />
      ) : null}
      {!shell.loading && pane === "projects" ? (
        <ProjectsBoard
          projects={shell.projects}
          project={shell.currentProject}
          onSelectProject={shell.onSelectProject}
          onOpenIssue={shell.onOpenIssue}
        />
      ) : null}
      {!shell.loading && pane === "workspace" ? (
        <DevWorkspace
          view={shell.workspaceView}
          graphs={shell.graphs}
          saving={shell.savingGraph}
          onView={shell.onWorkspaceView}
          onMove={shell.onMoveGraph}
        />
      ) : null}
      {!shell.loading && pane === "preview" ? (
        <PreviewPane
          owner={shell.owner}
          repo={shell.repo}
          path={shell.selectedPath}
          content={shell.fileContent}
          error={shell.fileError}
          loading={shell.fileLoading}
        />
      ) : null}
      {!shell.loading && pane === "team" ? (
        <div className="team-host">
          <AiTeam
            engineers={shell.engineers}
            issues={shell.issues}
            org={shell.teamNodes}
            orgEdges={shell.teamEdges}
            lastFinished={shell.lastFinished}
            chatWork={shell.chatWork}
            selectedId={shell.selectedEngineer}
            onSelect={shell.onSelectEngineer}
            onHire={shell.onHire}
            onEdit={shell.onEdit}
            onDelete={shell.onDelete}
            onTag={shell.onTagCite}
            onCommit={shell.onCommitTeam}
            saving={shell.savingOrg}
            flowCommand={shell.flowCommand}
            flowTick={shell.flowTick}
            interactive={shell.interactive}
            onInteractiveChange={shell.onInteractiveChange}
          />
          <EngineerDialog
            mode={shell.dialog}
            engineers={shell.engineers}
            focusId={shell.selectedEngineer}
            onClose={shell.onCloseDialog}
            onHire={shell.onHireSubmit}
            onEdit={shell.onEditSubmit}
            onDelete={shell.onDeleteSubmit}
          />
        </div>
      ) : null}
      {!shell.loading && pane === "hierarchy" ? (
        <OrgChart
          nodes={shell.org}
          orgEdges={shell.orgEdges}
          engineers={shell.engineers}
          issues={shell.issues}
          selectedId={shell.selectedEngineer}
          onSelect={shell.onSelectEngineer}
          onAttach={shell.onAttach}
          onCommit={shell.onCommit}
          onHire={shell.onHire}
          onEdit={shell.onEdit}
          onDelete={shell.onDelete}
          onTag={shell.onTagCite}
          saving={shell.savingOrg}
          flowCommand={shell.flowCommand}
          flowTick={shell.flowTick}
          interactive={shell.interactive}
          onInteractiveChange={shell.onInteractiveChange}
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
        owner={shell.owner}
        repo={shell.repo}
        selectedPath={shell.selectedPath}
        loading={shell.loading}
        error={shell.error}
        refreshTick={shell.repoTick}
        onRetry={shell.onRetry}
        onSelectFile={shell.onSelectFile}
      />
    );
  }
  return <CenterPane pane={pane} />;
}
