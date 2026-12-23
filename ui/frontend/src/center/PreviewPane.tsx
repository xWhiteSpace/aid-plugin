import { api } from "../api";

type Props = {
  owner: string;
  repo: string;
  path?: string | null;
  content?: string | null;
  error?: string | null;
  loading?: boolean;
};

function isImage(path: string): boolean {
  return /\.(png|jpe?g|gif|webp|svg)$/i.test(path);
}

function isMarkdown(path: string): boolean {
  return /\.(md|markdown)$/i.test(path);
}

function renderMarkdown(source: string): string {
  const escaped = source
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return escaped
    .replace(/^### (.*)$/gm, "<h3>$1</h3>")
    .replace(/^## (.*)$/gm, "<h2>$1</h2>")
    .replace(/^# (.*)$/gm, "<h1>$1</h1>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\n/g, "<br />");
}

export function PreviewPane({ owner, repo, path, content, error, loading }: Props) {
  if (!path) {
    return <p className="pane-empty">Select a file in the explorer to preview it.</p>;
  }
  return (
    <div className="pane-body file-view">
      <h2>{path}</h2>
      {loading && !isImage(path) ? <p className="pane-empty">Loading file…</p> : null}
      {error && !isImage(path) ? <p className="pane-error">{error}</p> : null}
      {isImage(path) ? <img className="preview-img" src={api.rawUrl(owner, repo, path)} alt={path} /> : null}
      {!loading && !error && isMarkdown(path) ? (
        <div className="preview-md" dangerouslySetInnerHTML={{ __html: renderMarkdown(content || "") }} />
      ) : null}
      {!loading && !error && !isImage(path) && !isMarkdown(path) ? (
        <pre className="file-content">{content || ""}</pre>
      ) : null}
    </div>
  );
}
