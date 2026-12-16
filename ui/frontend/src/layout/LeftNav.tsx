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
  onRetry: () => void;
  onSelectRepo: (owner: string, name: string) => void;
  onSelectIssue: (issue: Issue) => void;
  onSelectProject: (id: string) => void;
  onInsertIssue: (issue: Issue) => void;
};

export function LeftNav(props: Props) {
  return (
    <nav className="nav" aria-label="GitHub">
      <div className="pane-head">
        <h2>GitHub</h2>
      </div>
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
        <h2>Repository</h2>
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
        <h2>Issues</h2>
        {props.issues.length === 0 && !props.loading ? (
          <p className="pane-empty">No issues in this repository.</p>
        ) : (
          <ul className="list">
            {props.issues.map((issue) => (
              <li key={String(issue.id)}>
                <button
                  type="button"
                  className="row"
                  aria-current={props.selectedIssue === issue.number}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.setData("application/x-aid-issue", JSON.stringify(issue));
                    event.dataTransfer.effectAllowed = "copy";
                  }}
                  onClick={() => props.onSelectIssue(issue)}
                  onDoubleClick={() => props.onInsertIssue(issue)}
                >
                  {issue.kind ? <span className="kind-pill">{issue.kind}</span> : null}
                  <span className="row-title">
                    #{issue.number} {issue.title}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="pane-body" style={{ paddingTop: 0 }}>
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
        <h2>Projects</h2>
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
