import type { Project, VKind } from "../types";

type Props = {
  project?: Project | null;
  onOpenIssue: (number: number) => void;
};

export function ProjectsBoard({ project, onOpenIssue }: Props) {
  if (!project) {
    return <p className="pane-empty">No GitHub Project. Open one from the left nav or set GITHUB_TOKEN.</p>;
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
              return (
                <article
                  key={item.id}
                  className={`card${kind ? ` kind-${kind}` : ""}`}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.setData(
                      "application/x-aid-issue",
                      JSON.stringify({
                        number: item.issueNumber,
                        title: item.title,
                        kind: item.kind,
                      }),
                    );
                  }}
                >
                  {kind ? <span className="kind-pill">{kind}</span> : null}
                  <p className="row-title">{item.title}</p>
                  {item.issueNumber ? (
                    <button type="button" className="secondary" onClick={() => onOpenIssue(item.issueNumber as number)}>
                      #{item.issueNumber}
                    </button>
                  ) : null}
                </article>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}
