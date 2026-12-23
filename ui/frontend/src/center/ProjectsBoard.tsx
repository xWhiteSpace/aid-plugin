import { useState } from "react";
import { setIssueDrag } from "../drag";
import type { Project } from "../types";

type Props = {
  projects: Project[];
  project?: Project | null;
  onSelectProject: (id: string) => void;
  onOpenIssue: (number: number) => void;
};

export function ProjectsBoard({ projects, project, onSelectProject, onOpenIssue }: Props) {
  const [query, setQuery] = useState("");
  const visible = projects.filter((item) => item.title.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="pane-body">
      <div className="repo-picker">
        <label className="repo-find">
          <span className="sr-only">Find a project</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Find a project"
            aria-label="Find a project"
          />
        </label>
        <label className="repo-find">
          <span className="sr-only">Project</span>
          <select
            value={project?.id || ""}
            aria-label="Project"
            disabled={!projects.length}
            onChange={(event) => {
              if (event.target.value) onSelectProject(event.target.value);
            }}
          >
            {!projects.length ? <option value="">No projects</option> : null}
            {(visible.length ? visible : projects).map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!project ? <p className="pane-empty">No GitHub Project.</p> : null}
      {project ? (
        <div className="board" role="list" aria-label={project.title}>
          {project.columns.map((col) => (
            <section className="column" key={col.name} aria-label={col.name}>
              <h3>
                {col.name} ({col.items.length})
              </h3>
              {col.items.length === 0 ? <p className="pane-empty">No cards</p> : null}
              {col.items.map((item) => {
                const issueNumber = item.issueNumber ?? null;
                return (
                  <article
                    key={item.id}
                    className="card"
                    draggable={Boolean(issueNumber)}
                    tabIndex={issueNumber ? 0 : undefined}
                    role={issueNumber ? "button" : undefined}
                    onDragStart={(event) => {
                      if (!issueNumber) return;
                      setIssueDrag(event, {
                        number: issueNumber,
                        title: item.title,
                        kind: item.kind,
                      });
                    }}
                    onClick={() => {
                      if (issueNumber) onOpenIssue(issueNumber);
                    }}
                    onKeyDown={(event) => {
                      if (!issueNumber) return;
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onOpenIssue(issueNumber);
                      }
                    }}
                  >
                    <p className="card-title">{item.title}</p>
                    {issueNumber ? <span className="card-issue">#{issueNumber}</span> : null}
                  </article>
                );
              })}
            </section>
          ))}
        </div>
      ) : null}
    </div>
  );
}
