import { useEffect, useState, type KeyboardEvent } from "react";
import { api } from "../api";
import type { Issue, IssueComment, Repo } from "../types";

export function RepoView({
  repo,
  issueCount,
  projectCount,
}: {
  repo?: Repo | null;
  issueCount: number;
  projectCount: number;
}) {
  if (!repo) {
    return <p className="pane-empty">Select a repository in the explorer.</p>;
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
  owner,
  repo,
  onSelect,
}: {
  issues: Issue[];
  selected?: number | null;
  owner: string;
  repo: string;
  onSelect: (issue: Issue) => void;
}) {
  const current = issues.find((issue) => issue.number === selected) || issues[0] || null;
  const [comments, setComments] = useState<IssueComment[]>([]);

  useEffect(() => {
    if (!current) {
      setComments([]);
      return;
    }
    let cancelled = false;
    void api.comments(owner, repo, current.number).then(
      (payload) => {
        if (!cancelled) setComments(payload.comments);
      },
      () => {
        if (!cancelled) setComments([]);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [owner, repo, current]);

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
              aria-current={current?.number === issue.number}
              onClick={() => onSelect(issue)}
            >
              <span className="row-title">
                #{issue.number} {issue.title}
              </span>
              <span className="state-pill">{issue.state}</span>
            </button>
          </li>
        ))}
      </ul>
      {current ? (
        <article className="issue-detail">
          <header className="issue-head">
            <p className="issue-kicker">#{current.number}</p>
            <h2>{current.title}</h2>
            <div className="issue-meta">
              <span className={`state-pill state-${current.state}`}>{current.state}</span>
              {current.labels.map((label) => (
                <span key={label} className="label-pill">
                  {label}
                </span>
              ))}
            </div>
          </header>
          <div className="issue-body">{current.body || "No description."}</div>
          <section className="issue-comments" aria-label="Comments">
            <h3>{comments.length ? `${comments.length} comments` : "Comments"}</h3>
            {comments.length === 0 ? <p className="pane-empty">No comments.</p> : null}
            {comments.map((comment) => (
              <article key={String(comment.id)} className="issue-comment">
                <header>
                  <b>{comment.author || "Unknown"}</b>
                  {comment.createdAt ? <time dateTime={comment.createdAt}>{comment.createdAt.slice(0, 10)}</time> : null}
                </header>
                <p>{comment.body}</p>
              </article>
            ))}
          </section>
        </article>
      ) : (
        <p className="pane-empty">Select an issue to read it.</p>
      )}
    </div>
  );
}
