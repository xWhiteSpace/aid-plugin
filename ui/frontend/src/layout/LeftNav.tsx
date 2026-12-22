import { type KeyboardEvent } from "react";
import { setIssueDrag } from "../drag";
import type { Issue, Project, Repo } from "../types";

type Props = {
  repos: Repo[];
  issues: Issue[];
  projects: Project[];
  owner: string;
  repo: string;
  selectedIssue?: number | null;
  loading: boolean;
  error?: string | null;
  stub?: boolean;
  onRetry: () => void;
  onSelectRepo: (owner: string, name: string) => void;
  onSelectIssue: (issue: Issue) => void;
  onSelectProject: (id: string) => void;
  onInsertIssue: (issue: Issue) => void;
};

function onIssueKeys(event: KeyboardEvent<HTMLUListElement>) {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button.row")];
  const index = buttons.findIndex((button) => button === document.activeElement);
  if (index < 0) return;
  event.preventDefault();
  const next = event.key === "ArrowDown" ? Math.min(index + 1, buttons.length - 1) : Math.max(index - 1, 0);
  buttons[next]?.focus();
}

export function LeftNav(props: Props) {
  return (
    <nav className="nav" aria-label="GitHub">
      {props.stub ? <p className="stub-pill pane-stub">Stub</p> : null}
      {props.error ? (
        <div className="banner" role="alert">
          <span>{props.error}</span>
          <button type="button" className="secondary" onClick={props.onRetry}>
            Retry
          </button>
        </div>
      ) : null}
      {props.loading ? (
        <div className="pane-loading" aria-live="polite">
          <div className="skeleton" />
          <div className="skeleton" />
          <div className="skeleton" />
          Loading GitHub…
        </div>
      ) : null}
      <section className="nav-section">
        <h2>
          Repository <span className="nav-count">{props.repos.length}</span>
        </h2>
        {props.repos.length === 0 && !props.loading ? (
          <p className="pane-empty">No repositories. Set GITHUB_TOKEN to load live GitHub data.</p>
        ) : (
          <ul className="list">
            {props.repos.map((r) => (
              <li key={String(r.id)}>
                <button
                  type="button"
                  className="row"
                  aria-current={r.owner === props.owner && r.name === props.repo}
                  onClick={() => props.onSelectRepo(r.owner, r.name)}
                >
                  <span className="row-title">{r.fullName}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="nav-section">
        <h2>
          Issues <span className="nav-count">{props.issues.length}</span>
        </h2>
        {props.issues.length === 0 && !props.loading ? (
          <p className="pane-empty">No issues in this repository.</p>
        ) : (
          <ul
            className="list"
            onKeyDown={onIssueKeys}
          >
            {props.issues.map((issue) => (
              <li key={String(issue.id)}>
                <button
                  type="button"
                  className="row"
                  aria-current={props.selectedIssue === issue.number}
                  draggable
                  onDragStart={(event) => setIssueDrag(event, issue)}
                  onClick={() => props.onSelectIssue(issue)}
                  onDoubleClick={() => props.onInsertIssue(issue)}
                >
                  {issue.kind ? <span className={`kind-pill kind-${issue.kind}`}>{issue.kind}</span> : null}
                  <span className="row-title">
                    #{issue.number} {issue.title}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="nav-insert">
          <button
            type="button"
            className="secondary"
            disabled={!props.issues.length}
            onClick={() => {
              const issue = props.issues.find((i) => i.number === props.selectedIssue) || props.issues[0];
              if (issue) props.onInsertIssue(issue);
            }}
          >
            Insert issue
          </button>
        </div>
      </section>
      <section className="nav-section">
        <h2>
          Projects <span className="nav-count">{props.projects.length}</span>
        </h2>
        {props.projects.length === 0 && !props.loading ? (
          <p className="pane-empty">No GitHub Projects on this repository.</p>
        ) : (
          <ul className="list">
            {props.projects.map((project) => (
              <li key={project.id}>
                <button type="button" className="row" onClick={() => props.onSelectProject(project.id)}>
                  <span className="row-title">{project.title}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </nav>
  );
}
