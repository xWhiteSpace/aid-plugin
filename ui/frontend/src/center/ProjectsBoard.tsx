import { setIssueDrag } from "../drag";
import type { Project, VKind } from "../types";

type Props = {
  project?: Project | null;
  onOpenIssue: (number: number) => void;
};

export function ProjectsBoard({ project, onOpenIssue }: Props) {
  if (!project) {
    return <p className="pane-empty">No GitHub Project. Open Projects from the ribbon or set GITHUB_TOKEN.</p>;
  }
  return (
    <div className="pane-body">
      <div className="board" role="list" aria-label={project.title}>
        {project.columns.map((col) => (
          <section className="column" key={col.name} aria-label={col.name}>
            <h3>
              {col.name} ({col.items.length})
            </h3>
            {col.items.length === 0 ? <p className="pane-empty">No cards</p> : null}
            {col.items.map((item) => {
              const kind = (item.kind || "") as VKind | "";
              const issueNumber = item.issueNumber ?? null;
              return (
                <article
                  key={item.id}
                  className={`card${kind ? ` kind-${kind}` : ""}`}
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
                  {kind ? <span className={`kind-pill kind-${kind}`}>{kind}</span> : null}
                  <p className="card-title">{item.title}</p>
                  {issueNumber ? <span className="card-issue">#{issueNumber}</span> : null}
                </article>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}
