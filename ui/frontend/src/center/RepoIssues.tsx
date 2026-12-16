import type { Issue, Repo } from "../types";

export function RepoView({ repo }: { repo?: Repo | null }) {
  if (!repo) {
    return <p className="pane-empty">Select a repository in the GitHub nav.</p>;
  }
  return (
    <div className="pane-body">
      <p>{repo.description || "No description."}</p>
      {repo.url ? (
        <p>
          <a href={repo.url}>{repo.fullName}</a>
        </p>
      ) : (
        <p>{repo.fullName}</p>
      )}
    </div>
  );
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
    <div>
      <ul className="list">
        {issues.map((issue) => (
          <li key={String(issue.id)}>
            <button
              type="button"
              className="row"
              aria-current={selected === issue.number}
              onClick={() => onSelect(issue)}
            >
              {issue.kind ? <span className="kind-pill">{issue.kind}</span> : null}
              <span className="row-title">
                #{issue.number} {issue.title}
              </span>
              <span className="stub-pill">{issue.state}</span>
            </button>
          </li>
        ))}
      </ul>
      {current ? (
        <div className="pane-body">
          <h2>
            #{current.number} {current.title}
          </h2>
          <p>{current.body || "No description."}</p>
        </div>
      ) : (
        <p className="pane-empty">Select an issue to read it.</p>
      )}
    </div>
  );
}
