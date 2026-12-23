import { useEffect, useState, type KeyboardEvent } from "react";
import { api } from "../api";
import type { GitHubUser, Issue, IssueComment, Repo } from "../types";

export function RepoView({
  repo,
  repos,
  owner,
  name,
  issueCount,
  projectCount,
  signedIn,
  user,
  signingIn,
  signInCode,
  onSignIn,
  onSignOut,
  onSelectRepo,
}: {
  repo?: Repo | null;
  repos: Repo[];
  owner: string;
  name: string;
  issueCount: number;
  projectCount: number;
  signedIn: boolean;
  user?: GitHubUser | null;
  signingIn: boolean;
  signInCode?: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onSelectRepo: (owner: string, name: string) => void;
}) {
  const [query, setQuery] = useState("");
  const current = repos.find((item) => item.owner === owner && item.name === name);
  const visibleRepos = repos.filter((item) => item.fullName.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="pane-body">
      <div className="repo-picker">
        <div className="repo-account">
          {signedIn ? (
            <>
              <span>{user?.login || "GitHub"}</span>
              <button type="button" className="secondary" onClick={onSignOut}>
                Sign out
              </button>
            </>
          ) : (
            <button type="button" className="primary" disabled={signingIn} onClick={onSignIn}>
              {signingIn ? "Waiting for GitHub…" : "Sign in with GitHub"}
            </button>
          )}
        </div>
        {signInCode ? <p className="repo-code">Enter {signInCode} on GitHub</p> : null}
        <label className="repo-find">
          <span className="sr-only">Find a repository</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Find a repository"
            aria-label="Find a repository"
          />
        </label>
        <label className="repo-find">
          <span className="sr-only">Repository</span>
          <select
            value={`${owner}/${name}`}
            onChange={(event) => {
              const next = repos.find((item) => item.fullName === event.target.value);
              if (next) onSelectRepo(next.owner, next.name);
            }}
          >
            {(visibleRepos.length ? visibleRepos : repos).map((item) => (
              <option key={String(item.id)} value={item.fullName}>
                {item.fullName}
              </option>
            ))}
            {!repos.some((item) => item.owner === owner && item.name === name) ? (
              <option value={`${owner}/${name}`}>{current?.fullName || `${owner}/${name}`}</option>
            ) : null}
          </select>
        </label>
      </div>
      {repo ? (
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
      ) : (
        <p className="pane-empty">Select a repository.</p>
      )}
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
