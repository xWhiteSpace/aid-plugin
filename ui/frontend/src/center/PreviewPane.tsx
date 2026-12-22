import { useMemo, useState, type ChangeEvent } from "react";
import type { Issue } from "../types";
import { HTML_PREVIEW_SANDBOX } from "./previewSandbox";

type Props = {
  issue?: Issue | null;
};

function kindOf(file: File | string): "image" | "pdf" | "html" | "other" {
  const name = typeof file === "string" ? file : file.name;
  const type = typeof file === "string" ? "" : file.type;
  if (type.startsWith("image/") || /\.(png|jpe?g|gif|webp|svg)$/i.test(name)) return "image";
  if (type === "application/pdf" || /\.pdf$/i.test(name)) return "pdf";
  if (type.includes("html") || /\.(html?|svg)$/i.test(name)) return "html";
  return "other";
}

export function PreviewPane({ issue }: Props) {
  const [url, setUrl] = useState("");
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [fileKind, setFileKind] = useState<"image" | "pdf" | "html" | "other" | null>(null);
  const [html, setHtml] = useState<string | null>(null);

  const src = objectUrl || url;
  const previewKind = fileKind || (src ? kindOf(src) : null);

  const bodyHtml = useMemo(() => {
    if (html) return html;
    if (issue?.body && /<\/?[a-z][\s\S]*>/i.test(issue.body)) return issue.body;
    return null;
  }, [html, issue]);

  function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    const next = URL.createObjectURL(file);
    setObjectUrl(next);
    setFileKind(kindOf(file));
    if (kindOf(file) === "html") {
      file.text().then(setHtml);
    } else {
      setHtml(null);
    }
  }

  return (
    <div className="pane-body">
      <div className="composer-row" style={{ marginBottom: 12 }}>
        <input
          aria-label="Preview URL"
          placeholder="https://… or drop a file"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setFileKind(null);
          }}
        />
        <input type="file" aria-label="Open file" accept="image/*,.pdf,.html,.htm,.svg" onChange={onFile} />
      </div>
      {!src && !bodyHtml ? (
        <p className="pane-empty">Open a chart, image, PDF, or HTML.</p>
      ) : null}
      {previewKind === "image" && src ? (
        <img className="preview-img" src={src} alt={issue?.title || "Preview image"} />
      ) : null}
      {previewKind === "pdf" && src ? (
        <object className="preview-frame" data={src} type="application/pdf" aria-label="PDF preview">
          <a href={src}>Open PDF</a>
        </object>
      ) : null}
      {(previewKind === "html" || bodyHtml) && (src || bodyHtml) ? (
        <iframe className="preview-frame" title="HTML preview" sandbox={HTML_PREVIEW_SANDBOX} src={previewKind === "html" && src ? src : undefined} srcDoc={bodyHtml || undefined} />
      ) : null}
      {previewKind === "other" && src ? (
        <p>
          <a href={src}>{src}</a>
        </p>
      ) : null}
    </div>
  );
}
