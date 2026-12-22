import { useEffect, useState } from "react";
import { api } from "../api";
import { setFileDrag } from "../drag";
import { icons } from "../icons";
import type { GitHubUser, Repo, RepoEntry } from "../types";

type Props = {
  repos: Repo[];
  owner: string;
  repo: string;
  selectedPath?: string | null;
  loading: boolean;
  error?: string | null;
  signedIn: boolean;
  user?: GitHubUser | null;
  signingIn: boolean;
  signInCode?: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onRetry: () => void;
  onSelectRepo: (owner: string, name: string) => void;
  onSelectFile: (path: string) => void;
};

type TreeState = {
  entries: Record<string, RepoEntry[]>;
  open: Record<string, boolean>;
  error: string | null;
  loading: boolean;
};

function TreeRows({
  path,
  depth,
  tree,
  selectedPath,
  onToggle,
  onSelectFile,
}: {
  path: string;
  depth: number;
  tree: TreeState;
  selectedPath?: string | null;
  onToggle: (path: string) => void;
  onSelectFile: (path: string) => void;
}) {
  const rows = tree.entries[path] || [];
  return (
    <ul className="list explorer-list">
      {rows.map((entry) => {
        const expanded = !!tree.open[entry.path];
        return (
          <li key={entry.path}>
            <button
              type="button"
              className="row explorer-row"
              style={{ paddingLeft: 8 + depth * 12 }}
              aria-current={selectedPath === entry.path}
              aria-expanded={entry.type === "dir" ? expanded : undefined}
              draggable={entry.type === "file"}
              onDragStart={(event) => {
                if (entry.type === "file") setFileDrag(event, entry.path);
              }}
              onClick={() => (entry.type === "dir" ? onToggle(entry.path) : onSelectFile(entry.path))}
            >
              <span className="explorer-twist" aria-hidden="true">
                {entry.type === "dir" ? (expanded ? icons.expand : icons.chevron) : null}
              </span>
              <span className="explorer-icon" aria-hidden="true">
                {entry.type === "dir" ? icons.folder : icons.file}
              </span>
              <span className="row-title">{entry.name}</span>
            </button>
            {entry.type === "dir" && expanded ? (
              <TreeRows
                path={entry.path}
                depth={depth + 1}
                tree={tree}
                selectedPath={selectedPath}
                onToggle={onToggle}
                onSelectFile={onSelectFile}
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export function LeftNav(props: Props) {
  const [tree, setTree] = useState<TreeState>({ entries: {}, open: {}, error: null, loading: true });
  const [query, setQuery] = useState("");
  const current = props.repos.find((item) => item.owner === props.owner && item.name === props.repo);
  const visibleRepos = props.repos.filter((item) => item.fullName.toLowerCase().includes(query.trim().toLowerCase()));

  useEffect(() => {
    let cancelled = false;
    setTree({ entries: {}, open: {}, error: null, loading: true });
    void api.contents(props.owner, props.repo).then(
      (payload) => {
        if (cancelled) return;
        setTree({ entries: { "": payload.entries }, open: {}, error: null, loading: false });
      },
      (err: unknown) => {
        if (cancelled) return;
        setTree({
          entries: {},
          open: {},
          error: err instanceof Error ? err.message : "Could not load repository",
          loading: false,
        });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [props.owner, props.repo]);

  async function onToggle(path: string) {
    const expanded = !!tree.open[path];
    if (expanded) {
      setTree((currentTree) => ({ ...currentTree, open: { ...currentTree.open, [path]: false } }));
      return;
    }
    if (!tree.entries[path]) {
      try {
        const payload = await api.contents(props.owner, props.repo, path);
        setTree((currentTree) => ({
          ...currentTree,
          entries: { ...currentTree.entries, [path]: payload.entries },
          open: { ...currentTree.open, [path]: true },
          error: null,
        }));
      } catch (err) {
        setTree((currentTree) => ({
          ...currentTree,
          error: err instanceof Error ? err.message : "Could not open folder",
        }));
      }
      return;
    }
    setTree((currentTree) => ({ ...currentTree, open: { ...currentTree.open, [path]: true } }));
  }

  return (
    <nav className="nav explorer" aria-label="Repository explorer">
      {props.error || tree.error ? (
        <div className="banner" role="alert">
          <span>{props.error || tree.error}</span>
          <button type="button" className="secondary" onClick={props.onRetry}>
            Retry
          </button>
        </div>
      ) : null}
      <div className="explorer-head">
        <div className="explorer-account">
          {props.signedIn ? (
            <>
              <span>{props.user?.login || "GitHub"}</span>
              <button type="button" className="secondary" onClick={props.onSignOut}>
                Sign out
              </button>
            </>
          ) : (
            <button type="button" className="primary" disabled={props.signingIn} onClick={props.onSignIn}>
              {props.signingIn ? "Waiting for GitHub…" : "Sign in with GitHub"}
            </button>
          )}
        </div>
        {props.signInCode ? <p className="explorer-code">Enter {props.signInCode} on GitHub</p> : null}
        <label className="explorer-repo">
          <span className="sr-only">Find a repository</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Find a repository"
            aria-label="Find a repository"
          />
        </label>
        <label className="explorer-repo">
          <span className="sr-only">Repository</span>
          <select
            value={`${props.owner}/${props.repo}`}
            onChange={(event) => {
              const next = props.repos.find((item) => item.fullName === event.target.value);
              if (next) props.onSelectRepo(next.owner, next.name);
            }}
          >
            {(visibleRepos.length ? visibleRepos : props.repos).map((item) => (
              <option key={String(item.id)} value={item.fullName}>
                {item.fullName}
              </option>
            ))}
            {!props.repos.some((item) => item.owner === props.owner && item.name === props.repo) ? (
              <option value={`${props.owner}/${props.repo}`}>{current?.fullName || `${props.owner}/${props.repo}`}</option>
            ) : null}
          </select>
        </label>
      </div>
      {props.loading || tree.loading ? (
        <div className="pane-loading" aria-live="polite">
          <div className="skeleton" />
          <div className="skeleton" />
          <div className="skeleton" />
          Loading repository…
        </div>
      ) : null}
      {!props.loading && !tree.loading && !(tree.entries[""] || []).length && !tree.error ? (
        <p className="pane-empty">This repository is empty.</p>
      ) : null}
      {!props.loading && !tree.loading ? (
        <TreeRows
          path=""
          depth={0}
          tree={tree}
          selectedPath={props.selectedPath}
          onToggle={(path) => void onToggle(path)}
          onSelectFile={props.onSelectFile}
        />
      ) : null}
    </nav>
  );
}
