import { useEffect, useMemo, useState } from "react";
import type { HierarchyPayload, LeaderProfile, OrgEdge, OrgNode } from "../types";
import type { LeaderSettingsView } from "./leaderSettingsView";

type Props = {
  open: boolean;
  view: LeaderSettingsView;
  profiles: LeaderProfile[];
  hierarchy: HierarchyPayload | null;
  onView: (view: LeaderSettingsView) => void;
  onClose: () => void;
  onSave: (id: string, patch: Partial<LeaderProfile>) => Promise<void>;
};

function childrenOf(nodes: OrgNode[], parentId: string | null): OrgNode[] {
  return nodes
    .filter((node) => (node.parentId || null) === parentId && node.type === "role")
    .sort((a, b) => (a.rank || 99) - (b.rank || 99) || a.label.localeCompare(b.label));
}

function Tree({ nodes, parentId, depth }: { nodes: OrgNode[]; parentId: string | null; depth: number }) {
  const rows = childrenOf(nodes, parentId);
  if (!rows.length) return null;
  return (
    <ul className="leader-tree" data-depth={depth}>
      {rows.map((node) => (
        <li key={node.id}>
          <span className="leader-tree-name">{node.label}</span>
          <span className="leader-tree-meta">
            rank {node.rank ?? "—"}
            {node.engineerId ? ` · ${node.engineerId}` : ""}
          </span>
          <Tree nodes={nodes} parentId={node.id} depth={depth + 1} />
        </li>
      ))}
    </ul>
  );
}

function edgeLabel(edge: OrgEdge, nodes: OrgNode[]): string {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const source = byId.get(edge.source)?.label || edge.source;
  const target = byId.get(edge.target)?.label || edge.target;
  return `${source} ${edge.relationship} ${target}`;
}

export function LeaderSettings({
  open,
  view,
  profiles,
  hierarchy,
  onView,
  onClose,
  onSave,
}: Props) {
  const [selectedId, setSelectedId] = useState(profiles[0]?.id || "aid");
  const selected = profiles.find((row) => row.id === selectedId) || profiles[0] || null;
  const [name, setName] = useState("");
  const [roleProfile, setRoleProfile] = useState("");
  const [coreObjective, setCoreObjective] = useState("");
  const [reportsTo, setReportsTo] = useState("");
  const [stages, setStages] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const current = profiles.find((row) => row.id === selectedId) || profiles[0];
    if (!current) return;
    setSelectedId(current.id);
    setName(current.name);
    setRoleProfile(current.roleProfile);
    setCoreObjective(current.coreObjective);
    setReportsTo(current.reportsTo || "");
    setStages((current.stages || []).join(", "));
    setError(null);
  }, [open, profiles, selectedId]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    if (!open) return;
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const nodes = hierarchy?.nodes || [];
  const edges = hierarchy?.edges || [];
  const rankOrder = hierarchy?.rankOrder || profiles.map((row) => row.id);
  const orderedProfiles = useMemo(() => {
    const byId = new Map(profiles.map((row) => [row.id, row]));
    return rankOrder.map((id) => byId.get(id)).filter((row): row is LeaderProfile => !!row);
  }, [profiles, rankOrder]);

  if (!open) return null;

  async function save() {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      await onSave(selected.id, {
        name: name.trim() || selected.name,
        roleProfile,
        coreObjective,
        reportsTo: reportsTo.trim() ? reportsTo.trim() : null,
        stages: stages.split(",").map((item) => item.trim()).filter(Boolean),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save leader profile");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-back" onClick={onClose} role="presentation">
      <div
        className="modal modal-wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="leader-settings-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="leader-settings-title">Leader settings</h2>
        <div className="seg" role="tablist" aria-label="Leader settings views">
          <button type="button" role="tab" aria-selected={view === "profiles"} aria-pressed={view === "profiles"} onClick={() => onView("profiles")}>
            Leader profiles
          </button>
          <button type="button" role="tab" aria-selected={view === "hierarchy"} aria-pressed={view === "hierarchy"} onClick={() => onView("hierarchy")}>
            Hierarchy
          </button>
          <button type="button" role="tab" aria-selected={view === "edges"} aria-pressed={view === "edges"} onClick={() => onView("edges")}>
            Typed edges
          </button>
        </div>
        {view === "profiles" ? (
          <div className="leader-settings-grid">
            <ul className="leader-list" aria-label="Leaders by rank">
              {orderedProfiles.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    className={row.id === selected?.id ? "selected" : ""}
                    aria-current={row.id === selected?.id ? "true" : undefined}
                    onClick={() => setSelectedId(row.id)}
                  >
                    <strong>{row.name}</strong>
                    <span>rank {row.rank}</span>
                  </button>
                </li>
              ))}
            </ul>
            {selected ? (
              <div>
                <p className="leader-tree-meta">
                  {selected.id} · reports to {selected.reportsTo || "nobody"} · stages {(selected.stages || []).join(", ") || "none"}
                </p>
                <div className="field">
                  <label htmlFor="leader-name">Name</label>
                  <input id="leader-name" value={name} onChange={(event) => setName(event.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="leader-role">Role profile</label>
                  <textarea id="leader-role" value={roleProfile} onChange={(event) => setRoleProfile(event.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="leader-objective">Core objective</label>
                  <textarea id="leader-objective" value={coreObjective} onChange={(event) => setCoreObjective(event.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="leader-reports">Reports to</label>
                  <input id="leader-reports" value={reportsTo} onChange={(event) => setReportsTo(event.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="leader-stages">Stages owned</label>
                  <input id="leader-stages" value={stages} onChange={(event) => setStages(event.target.value)} />
                </div>
                <p>
                  Deliverables: {(selected.deliverables || []).join(", ") || "none"}
                </p>
              </div>
            ) : (
              <p>No leader profiles loaded.</p>
            )}
          </div>
        ) : null}
        {view === "hierarchy" ? (
          <div>
            <p className="leader-tree-meta">A.I.D is rank 1. Req Guardian is rank 2. The other ten leaders are rank 3 and report to A.I.D.</p>
            <Tree nodes={nodes} parentId={null} depth={0} />
          </div>
        ) : null}
        {view === "edges" ? (
          <table className="leader-edges">
            <thead>
              <tr>
                <th>Relationship</th>
                <th>From</th>
                <th>To</th>
              </tr>
            </thead>
            <tbody>
              {edges.map((edge) => (
                <tr key={edge.id}>
                  <td>{edge.relationship}</td>
                  <td>{nodes.find((node) => node.id === edge.source)?.label || edge.source}</td>
                  <td>{nodes.find((node) => node.id === edge.target)?.label || edge.target}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        {view === "edges" && !edges.length ? <p>No typed edges.</p> : null}
        <p className="sr-only">{edges.map((edge) => edgeLabel(edge, nodes)).join(". ")}</p>
        {error ? (
          <div className="banner" role="alert">
            {error}
          </div>
        ) : null}
        <div className="modal-actions">
          <button type="button" className="secondary" onClick={onClose}>
            Close
          </button>
          {view === "profiles" ? (
            <button type="button" className="primary" disabled={busy || !selected} onClick={() => void save()}>
              Save profile
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
