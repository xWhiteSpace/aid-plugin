import type { KeyboardEvent } from "react";
import type { Issue, Repo } from "../types";

export function RepoView({
  repo,
  issueCount,
  projectCount,
  filePath,
  fileContent,
  fileError,
  fileLoading,
}: {
  repo?: Repo | null;
  issueCount: number;
  projectCount: number;
  filePath?: string | null;
  fileContent?: string | null;
  fileError?: string | null;
  fileLoading?: boolean;
}) {
  if (!repo) {
    return <p className="pane-empty">Select a repository in the explorer.</p>;
  }
  if (filePath) {
    return (
      <div className="pane-body file-view">
        <h2>{filePath}</h2>
        {fileLoading ? <p className="pane-empty">Loading file…</p> : null}
        {fileError ? <p className="pane-error">{fileError}</p> : null}
        {!fileLoading && !fileError ? <pre className="file-content">{fileContent || ""}</pre> : null}
      </div>
    );
  }
  return (
    <div className="pane-body">
      <article className="repo-card">
        <h2>{repo.fullName}</h2>
        <p>{repo.description || "No description."}</p>
        {repo.url ? (
          <p>
            <a href={repo.url}>{repo.url}</a>
          </p>
        ) : null}
        <div className="repo-stats">
          <div className="repo-stat">
            <b>{issueCount}</b>
            <span>Issues</span>
          </div>
          <div className="repo-stat">
            <b>{projectCount}</b>
            <span>Projects</span>
          </div>
        </div>
      </article>
    </div>
  );
}

function onIssueKeys(event: KeyboardEvent<HTMLUListElement>, issues: Issue[], onSelect: (issue: Issue) => void) {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button.row")];
  const index = buttons.findIndex((button) => button === document.activeElement);
  if (index < 0) return;
  event.preventDefault();
  const next = event.key === "ArrowDown" ? Math.min(index + 1, buttons.length - 1) : Math.max(index - 1, 0);
  buttons[next]?.focus();
  const issue = issues[next];
  if (issue) onSelect(issue);
}

export function IssuesView({
  issues,
  selected,
  onSelect,
}: {
  issues: Issue[];
  selected?: number | null;
  onSelect: (issue: Issue) => void;
}) {
  const current = issues.find((issue) => issue.number === selected) || null;
  if (!issues.length) {
    return <p className="pane-empty">No issues in this repository.</p>;
  }
  return (
    <div className="issues-split">
      <ul className="list issues-list" onKeyDown={(event) => onIssueKeys(event, issues, onSelect)}>
        {issues.map((issue) => (
          <li key={String(issue.id)}>
            <button
              type="button"
              className="row"
              aria-current={selected === issue.number}
              onClick={() => onSelect(issue)}
            >
              {issue.kind ? <span className={`kind-pill kind-${issue.kind}`}>{issue.kind}</span> : null}
              <span className="row-title">
                #{issue.number} {issue.title}
              </span>
              <span className="state-pill">{issue.state}</span>
            </button>
          </li>
        ))}
      </ul>
      {current ? (
        <div className="issue-detail">
          <h2>
            #{current.number} {current.title}
          </h2>
          <div className="issue-meta">
            <span className="state-pill">{current.state}</span>
            {current.kind ? <span className={`kind-pill kind-${current.kind}`}>{current.kind}</span> : null}
            {current.labels.map((label) => (
              <span key={label} className="stub-pill">
                {label}
              </span>
            ))}
          </div>
          <p className="issue-body">{current.body || "No description."}</p>
          {current.url ? (
            <p>
              <a href={current.url}>Open on GitHub</a>
            </p>
          ) : null}
        </div>
      ) : (
        <p className="pane-empty">Select an issue to read it.</p>
      )}
    </div>
  );
}
