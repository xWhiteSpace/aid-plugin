import { useCallback, useEffect, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from "react";
import {
  Handle,
  MarkerType,
  Position,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeMouseHandler,
  type EdgeMouseHandler,
  type NodeTypes,
  type OnReconnect,
} from "@xyflow/react";
import { api } from "../api";
import { AidCanvas } from "../canvas/AidCanvas";
import { itemDrawerFields, linkDrawerFields } from "./drawers";
import {
  allowedTypes,
  applyDrafts,
  canDelete,
  canHide,
  canRetype,
  canReverse,
  draftFromLink,
  type EditLink,
} from "./edit";
import { edgeMoves, highlightItem, highlightLink, linkKey } from "./flow";
import { cardPosition, groupByLane, laneOffset, laneSize, type LaneGroup } from "./lanes";
import type { DrawerField, LinkDraft, SaveWrite, ThreadItem, ThreadLink, ThreadPayload, ThreadType } from "./types";

type LaneData = {
  label: string;
  name: string;
  colour: string;
  count: number;
  collapsed: boolean;
  onToggle: (id: string) => void;
};

type CardData = {
  item: ThreadItem;
  dim: boolean;
  lit: boolean;
  editing: boolean;
};

type MenuState = {
  x: number;
  y: number;
  link?: EditLink | null;
  itemId?: string | null;
};

function LaneNode({ data, id }: { data: LaneData; id: string }) {
  return (
    <div className={`thread-lane colour-${data.colour}${data.collapsed ? " collapsed" : ""}`}>
      <button type="button" className="thread-lane-head" onClick={() => data.onToggle(id.replace("lane:", ""))}>
        <span className="thread-lane-id">{data.label}</span>
        <span className="thread-lane-name">{data.collapsed ? data.count : data.name}</span>
        <span className="thread-lane-count">{data.count}</span>
      </button>
    </div>
  );
}

function CardNode({ data, selected }: { data: CardData; selected?: boolean }) {
  const item = data.item;
  const stage = item.lane === "shared" ? "Shared" : item.lane === "none" ? "No stage" : item.lane;
  return (
    <div
      className={`thread-card type-${item.type}${selected ? " selected" : ""}${data.lit ? " lit" : ""}${data.dim ? " dim" : ""}`}
    >
      <Handle type="target" position={Position.Left} />
      <span className="thread-stripe" />
      <div className="thread-card-top">
        <span className="thread-kind">{item.type}</span>
        <span className="thread-stage">{stage}</span>
      </div>
      <strong>{cardTitle(item)}</strong>
      <div className="thread-meta">{cardMeta(item)}</div>
      {item.stage_warning ? <div className="thread-warn">Unknown stage</div> : null}
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

function cardTitle(item: ThreadItem): string {
  if (item.type === "issue") return `#${item.id.replace("issue:", "")} ${item.title}`;
  if (item.type === "pr") return `PR #${item.id.replace("pr:", "")} ${item.title}`;
  if (item.type === "file") return item.title;
  return `${item.id.replace("record:", "")} ${item.title}`;
}

function cardMeta(item: ThreadItem): string {
  if (item.type === "issue") {
    const wait = item.waiting && item.waiting.length ? " · Waiting" : "";
    return `${item.status || "Backlog"}${item.team ? ` · ${item.team}` : ""}${wait}`;
  }
  if (item.type === "record" && item.proof) return item.proof;
  if (item.type === "test") return `${item.data.level || "test"} · ${item.result || "not run"}`;
  if (item.type === "evidence") {
    const outcome = String(item.data.outcome || "");
    if (outcome === "pass") return "pass ✓";
    if (outcome === "fail") return "fail ✕";
    return outcome || "evidence";
  }
  if (item.type === "pr") return item.status || "pr";
  return item.type;
}

const nodeTypes = {
  lane: LaneNode,
  card: CardNode,
} satisfies NodeTypes;

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function edgeColour(link: ThreadLink): string {
  if (link.type === "evidences") {
    const colour = link.look && typeof link.look.colour === "string" ? link.look.colour : "";
    return colour || "#57d38c";
  }
  if (link.type === "blocks") return link.waiting ? "#ff6b6b" : "#8b93a1";
  const colour = link.look && typeof link.look.colour === "string" ? link.look.colour : "";
  return colour || "#6cb6ff";
}

function ThreadCanvas({
  groups,
  links,
  highlight,
  selectedId,
  selectedLink,
  reduced,
  editing,
  onToggleLane,
  onNodeClick,
  onEdgeClick,
  onPaneClick,
  onConnect,
  onReconnect,
  onEdgeContextMenu,
  onNodeContextMenu,
  onPaneContextMenu,
}: {
  groups: LaneGroup[];
  links: EditLink[];
  highlight: { nodes: Set<string>; edges: Set<string> } | null;
  selectedId: string | null;
  selectedLink: string | null;
  reduced: boolean;
  editing: boolean;
  onToggleLane: (id: string) => void;
  onNodeClick: NodeMouseHandler;
  onEdgeClick: EdgeMouseHandler;
  onPaneClick: () => void;
  onConnect: (connection: Connection) => void;
  onReconnect: OnReconnect;
  onEdgeContextMenu: (event: ReactMouseEvent, edge: Edge) => void;
  onNodeContextMenu: (event: ReactMouseEvent, node: Node) => void;
  onPaneContextMenu: (event: ReactMouseEvent | MouseEvent) => void;
}) {
  const { fitView } = useReactFlow();
  const visibleIds = useMemo(() => {
    const ids = new Set<string>();
    for (const group of groups) {
      if (group.collapsed) continue;
      for (const item of group.items) ids.add(item.id);
    }
    return ids;
  }, [groups]);

  const nodes = useMemo<Node[]>(() => {
    const next: Node[] = [];
    groups.forEach((group, index) => {
      const size = laneSize(group);
      next.push({
        id: `lane:${group.lane.id}`,
        type: "lane",
        position: { x: laneOffset(groups, index), y: 0 },
        data: {
          label: group.lane.id === "shared" ? "Shared" : group.lane.id === "none" ? "No stage" : group.lane.id,
          name: group.lane.name,
          colour: group.lane.colour,
          count: group.count,
          collapsed: group.collapsed,
          onToggle: onToggleLane,
        },
        style: { width: size.width, height: size.height },
        draggable: false,
        selectable: false,
        connectable: false,
      });
      if (group.collapsed) return;
      group.items.forEach((item, row) => {
        const lit = !!highlight && highlight.nodes.has(item.id);
        const dim = !!highlight && !lit;
        next.push({
          id: item.id,
          type: "card",
          parentId: `lane:${group.lane.id}`,
          extent: "parent",
          position: cardPosition(row),
          data: { item, dim, lit, editing },
          selected: item.id === selectedId,
          draggable: false,
          connectable: editing,
        });
      });
    });
    return next;
  }, [editing, groups, highlight, onToggleLane, selectedId]);

  const edges = useMemo<Edge[]>(() => {
    const next: Edge[] = [];
    for (const link of links) {
      if (!visibleIds.has(link.from_id) || !visibleIds.has(link.to_id)) continue;
      const key = linkKey(link);
      const flow = link.flow || "none";
      const source = flow === "reverse" ? link.to_id : link.from_id;
      const target = flow === "reverse" ? link.from_id : link.to_id;
      const lit = !!highlight && highlight.edges.has(key);
      const dim = !!highlight && !lit;
      const moves = lit && edgeMoves(link) && !reduced;
      const thick = lit && (reduced || !edgeMoves(link));
      const draft = !!link.draft || link.state === "draft";
      const proposed = link.state === "proposed";
      next.push({
        id: key,
        source,
        target,
        label: draft ? `${link.label} · not saved` : proposed ? `${link.label} · proposed` : link.label,
        animated: moves,
        selected: key === selectedLink,
        reconnectable: editing,
        markerEnd: flow === "none" ? undefined : { type: MarkerType.ArrowClosed, color: edgeColour(link) },
        style: {
          stroke: edgeColour(link),
          strokeWidth: thick ? 4 : lit ? 2.5 : link.type === "blocks" && link.waiting ? 3 : 1.5,
          strokeDasharray: draft || proposed || flow === "none" || link.look?.line === "dotted" ? "6 4" : undefined,
          opacity: dim ? 0.18 : 1,
        },
        data: { link },
      });
    }
    return next;
  }, [editing, highlight, links, reduced, selectedLink, visibleIds]);

  useEffect(() => {
    if (!nodes.length) return;
    const frame = window.requestAnimationFrame(() => {
      void fitView({ padding: 0.16, minZoom: 0.45, maxZoom: 1 });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [fitView, groups.length, nodes.length]);

  return (
    <AidCanvas
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      onNodeClick={onNodeClick}
      onEdgeClick={onEdgeClick}
      onPaneClick={onPaneClick}
      onConnect={editing ? onConnect : undefined}
      onReconnect={editing ? onReconnect : undefined}
      onEdgeContextMenu={onEdgeContextMenu}
      onNodeContextMenu={onNodeContextMenu}
      onPaneContextMenu={onPaneContextMenu}
      fitView
      minZoom={0.35}
      maxZoom={1.6}
      nodesDraggable={false}
      nodesConnectable={editing}
      edgesReconnectable={editing}
      elementsSelectable
      panOnScroll
      deleteKeyCode={null}
      onlyRenderVisibleElements
      aria-label="Digital thread"
    />
  );
}

function Drawer({
  title,
  fields,
  actions,
  onClose,
  onJump,
}: {
  title: string;
  fields: DrawerField[];
  actions?: Array<{ id: string; label: string; onClick: () => void }>;
  onClose: () => void;
  onJump: (id: string) => void;
}) {
  return (
    <aside className="thread-drawer" aria-label="Properties">
      <div className="thread-drawer-head">
        <h2>{title}</h2>
        <button type="button" className="secondary" onClick={onClose}>
          Close
        </button>
      </div>
      <dl>
        {fields.map((row) => (
          <div key={row.label} className="thread-field">
            <dt>{row.label}</dt>
            <dd>
              {row.jump ? (
                <button type="button" className="thread-jump" onClick={() => onJump(row.jump!)}>
                  {row.value}
                </button>
              ) : (
                row.value
              )}
            </dd>
          </div>
        ))}
      </dl>
      {actions && actions.length ? (
        <div className="thread-drawer-actions">
          {actions.map((action) => (
            <button key={action.id} type="button" onClick={action.onClick}>
              {action.label}
            </button>
          ))}
        </div>
      ) : null}
    </aside>
  );
}

export function DigitalThread() {
  const [payload, setPayload] = useState<ThreadPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refuse, setRefuse] = useState<string | null>(null);
  const [filter, setFilter] = useState<string[] | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedLink, setSelectedLink] = useState<EditLink | null>(null);
  const [reduced, setReduced] = useState(prefersReducedMotion);
  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState<LinkDraft[]>([]);
  const [undo, setUndo] = useState<LinkDraft[][]>([]);
  const [clipboard, setClipboard] = useState<EditLink[]>([]);
  const [picker, setPicker] = useState<{ from: string; to: string; mode: "create" | "retype"; link?: EditLink } | null>(null);
  const [savePreview, setSavePreview] = useState<SaveWrite[] | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [customForm, setCustomForm] = useState({
    id: "x:inspired-by",
    label: "was inspired by",
    reverse: "inspired",
    from: "issue,record",
    to: "file,record",
    out: "0..*",
    inn: "0..*",
    flow: "none",
    colour: "yellow",
    line: "dotted",
  });

  const load = useCallback(async () => {
    setError(null);
    try {
      const next = await api.thread();
      setPayload(next);
      const empty: Record<string, boolean> = {};
      for (const lane of next.lanes) {
        if (!next.items.some((item) => item.lane === lane.id)) empty[lane.id] = true;
      }
      setCollapsed(empty);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the digital thread");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReduced(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const itemMap = useMemo(() => new Map((payload?.items || []).map((row) => [row.id, row])), [payload]);
  const typeMap = useMemo(() => new Map((payload?.types || []).map((row) => [row.id, row])), [payload]);

  const applied = useMemo(() => {
    if (!payload) return { links: [] as EditLink[], hidden: [] as EditLink[], error: null as string | null };
    return applyDrafts(payload.links, payload.hiddenLinks || [], drafts, itemMap, typeMap);
  }, [payload, drafts, itemMap, typeMap]);

  const groups = useMemo(() => {
    if (!payload) return [];
    return groupByLane(payload.items, payload.lanes, collapsed, filter);
  }, [payload, collapsed, filter]);

  const highlight = useMemo(() => {
    if (!payload) return null;
    if (selectedLink) return highlightLink(selectedLink, applied.links, payload.types);
    if (selectedId) return highlightItem(selectedId, applied.links, payload.types);
    return null;
  }, [payload, selectedId, selectedLink, applied.links]);

  const selectedItem = payload?.items.find((item) => item.id === selectedId) || null;
  const drawerFields = selectedLink
    ? linkDrawerFields(selectedLink, payload?.types.find((row) => row.id === selectedLink.type)).map((row) =>
        row.label === "State" && selectedLink.draft ? { ...row, value: "draft" } : row,
      )
    : selectedItem
      ? itemDrawerFields(selectedItem)
      : [];
  const drawerTitle = selectedLink ? selectedLink.label : selectedItem ? selectedItem.title : "";
  const hiddenCount = applied.hidden.length;

  const pushDraft = useCallback((draft: LinkDraft) => {
    setRefuse(null);
    setDrafts((current) => {
      const next = current.concat(draft);
      const trial = payload
        ? applyDrafts(payload.links, payload.hiddenLinks || [], next, itemMap, typeMap)
        : { error: "thread is not loaded" };
      if (trial.error) {
        setRefuse(trial.error);
        return current;
      }
      setUndo((stack) => stack.concat([current]));
      return next;
    });
  }, [itemMap, payload, typeMap]);

  const undoDraft = useCallback(() => {
    setUndo((stack) => {
      if (!stack.length) return stack;
      const prev = stack[stack.length - 1];
      setDrafts(prev);
      setRefuse(null);
      return stack.slice(0, -1);
    });
  }, []);

  const onToggleLane = useCallback((id: string) => {
    setCollapsed((current) => ({ ...current, [id]: !current[id] }));
  }, []);

  const onNodeClick: NodeMouseHandler = (_event, node) => {
    if (node.type !== "card") return;
    setSelectedLink(null);
    setSelectedId(node.id);
    setMenu(null);
  };

  const onEdgeClick: EdgeMouseHandler = (_event, edge) => {
    const link = (edge.data as { link?: EditLink } | undefined)?.link;
    if (!link) return;
    setSelectedId(null);
    setSelectedLink(link);
    setMenu(null);
  };

  function toggleFilter(id: string) {
    setFilter((current) => {
      if (current && current.length === 1 && current[0] === id) return null;
      return [id];
    });
  }

  function onConnect(connection: Connection) {
    if (!editing || !connection.source || !connection.target) return;
    setPicker({ from: connection.source, to: connection.target, mode: "create" });
    setRefuse(null);
  }

  const onReconnect: OnReconnect = (oldEdge, connection) => {
    const link = (oldEdge.data as { link?: EditLink } | undefined)?.link;
    if (!editing || !link || !connection.source || !connection.target) return;
    const spec = typeMap.get(link.type);
    const flow = spec?.flow || link.flow || "none";
    const newFrom = flow === "reverse" ? connection.target : connection.source;
    const newTo = flow === "reverse" ? connection.source : connection.target;
    pushDraft(draftFromLink("reconnect", link, { new_from: newFrom, new_to: newTo }));
  };

  function pickType(spec: ThreadType, from: string, to: string) {
    if (!picker) return;
    if (picker.mode === "retype" && picker.link) {
      pushDraft(draftFromLink("retype", picker.link, { new_type: spec.id }));
    } else {
      pushDraft({ op: "create", from, type: spec.id, to });
    }
    setPicker(null);
  }

  async function openSave() {
    setRefuse(null);
    try {
      const preview = await api.threadPreview(drafts);
      setSavePreview(preview.writes);
    } catch (err) {
      setRefuse(err instanceof Error ? err.message : "Save refused");
    }
  }

  async function confirmSave() {
    setRefuse(null);
    try {
      await api.threadSave(drafts);
      setDrafts([]);
      setUndo([]);
      setSavePreview(null);
      setSelectedLink(null);
      await load();
    } catch (err) {
      setRefuse(err instanceof Error ? err.message : "Save refused");
    }
  }

  function copySelected() {
    if (selectedLink) setClipboard([selectedLink]);
  }

  function pasteClipboard() {
    if (!editing || !clipboard.length) return;
    const ends = selectedId
      ? null
      : selectedLink
        ? { from: selectedLink.from_id, to: selectedLink.to_id }
        : null;
    for (const row of clipboard) {
      const from = ends?.from || row.from_id;
      const to = selectedId && selectedId !== from ? selectedId : ends?.to || row.to_id;
      pushDraft({ op: "create", from, type: row.type, to });
    }
  }

  function deleteSelected() {
    if (!editing || !selectedLink) return;
    const spec = typeMap.get(selectedLink.type);
    if (canDelete(spec, selectedLink)) {
      pushDraft(draftFromLink("delete", selectedLink));
      setSelectedLink(null);
      return;
    }
    if (canHide(spec, selectedLink.type)) {
      pushDraft(draftFromLink("hide", selectedLink));
      setSelectedLink(null);
      return;
    }
    setRefuse(`cannot delete ${selectedLink.type}`);
  }

  function onKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    const meta = event.metaKey || event.ctrlKey;
    if (meta && event.key.toLowerCase() === "z") {
      event.preventDefault();
      undoDraft();
      return;
    }
    if (meta && event.key.toLowerCase() === "c") {
      event.preventDefault();
      copySelected();
      return;
    }
    if (meta && event.key.toLowerCase() === "v") {
      event.preventDefault();
      pasteClipboard();
      return;
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      deleteSelected();
    }
  }

  async function saveCustomType() {
    setRefuse(null);
    try {
      const current = await api.threadLinkTypes();
      const next = (current.types || []).filter((row) => row.id !== customForm.id);
      next.push({
        id: customForm.id,
        label: customForm.label,
        reverse: customForm.reverse,
        from: customForm.from.split(",").map((part) => part.trim()).filter(Boolean),
        to: customForm.to.split(",").map((part) => part.trim()).filter(Boolean),
        out: customForm.out,
        in: customForm.inn,
        flow: customForm.flow,
        look: { colour: customForm.colour, line: customForm.line },
      });
      await api.saveThreadLinkTypes({ types: next, look: current.look || {} });
      setCustomOpen(false);
      await load();
    } catch (err) {
      setRefuse(err instanceof Error ? err.message : "Custom type refused");
    }
  }

  const pickerChoices = picker
    ? allowedTypes(itemMap, payload?.types || [], applied.links, picker.from, picker.to)
    : [];

  const drawerActions = [];
  if (editing && selectedLink) {
    const spec = typeMap.get(selectedLink.type);
    if (canRetype(spec)) {
      drawerActions.push({
        id: "retype",
        label: "Retype",
        onClick: () => setPicker({ from: selectedLink.from_id, to: selectedLink.to_id, mode: "retype", link: selectedLink }),
      });
    }
    if (canReverse(spec, selectedLink, itemMap) && canRetype(spec)) {
      drawerActions.push({
        id: "reverse",
        label: "Reverse",
        onClick: () => pushDraft(draftFromLink("reverse", selectedLink)),
      });
    }
    if (canHide(spec, selectedLink.type)) {
      drawerActions.push({
        id: "hide",
        label: "Hide",
        onClick: () => pushDraft(draftFromLink("hide", selectedLink)),
      });
    }
    if (canDelete(spec, selectedLink)) {
      drawerActions.push({
        id: "delete",
        label: "Delete",
        onClick: () => {
          pushDraft(draftFromLink("delete", selectedLink));
          setSelectedLink(null);
        },
      });
    }
  }
  if (editing && applied.hidden.length) {
    for (const link of applied.hidden.slice(0, 8)) {
      drawerActions.push({
        id: `show-${linkKey(link)}`,
        label: `Show ${link.label}`,
        onClick: () => pushDraft(draftFromLink("show", link)),
      });
    }
  }

  return (
    <div className="pane-body thread-pane" tabIndex={0} onKeyDown={onKey}>
      <div className="chart-panel thread-toolbar">
        <span className="chart-hint">{editing ? "Editing links. Drafts stay until Save." : "Read-only. Lane order is display order."}</span>
        <label className="thread-switch">
          <input
            type="checkbox"
            checked={editing}
            onChange={(event) => {
              setEditing(event.target.checked);
              setPicker(null);
              setMenu(null);
            }}
          />
          Edit links
        </label>
        {editing ? (
          <>
            <button type="button" onClick={() => void openSave()} disabled={!drafts.length}>
              Save
            </button>
            <button type="button" onClick={undoDraft} disabled={!undo.length}>
              Undo
            </button>
            <button type="button" onClick={copySelected} disabled={!selectedLink}>
              Copy
            </button>
            <button type="button" onClick={pasteClipboard} disabled={!clipboard.length}>
              Paste
            </button>
            <button type="button" onClick={() => setCustomOpen(true)}>
              Link types
            </button>
          </>
        ) : null}
        <span className="chart-hint">{hiddenCount} hidden</span>
        {drafts.length ? <span className="chart-hint">{drafts.length} draft{drafts.length === 1 ? "" : "s"}</span> : null}
        <div className="thread-filters" role="group" aria-label="Stage filters">
          <button type="button" aria-pressed={!filter} onClick={() => setFilter(null)}>
            All
          </button>
          {(payload?.lanes || []).map((lane) => (
            <button
              key={lane.id}
              type="button"
              aria-pressed={!filter || filter.includes(lane.id)}
              onClick={() => toggleFilter(lane.id)}
            >
              {lane.id === "shared" ? "Shared" : lane.id === "none" ? "No stage" : lane.id}
            </button>
          ))}
        </div>
        {refuse ? (
          <span className="chart-alert" role="alert">
            {refuse}
          </span>
        ) : null}
        {error ? (
          <span className="chart-alert" role="alert">
            {error}
          </span>
        ) : null}
        {!payload && !error ? <span className="chart-hint">Loading thread…</span> : null}
        {payload && !payload.items.length ? <span className="chart-hint">No indexed issues, files, records or tests yet.</span> : null}
      </div>
      <div className="thread-body">
        <div className="chart">
          <ReactFlowProvider>
            <ThreadCanvas
              groups={groups}
              links={applied.links}
              highlight={highlight}
              selectedId={selectedId}
              selectedLink={selectedLink ? linkKey(selectedLink) : null}
              reduced={reduced}
              editing={editing}
              onToggleLane={onToggleLane}
              onNodeClick={onNodeClick}
              onEdgeClick={onEdgeClick}
              onPaneClick={() => {
                setSelectedId(null);
                setSelectedLink(null);
                setMenu(null);
              }}
              onConnect={onConnect}
              onReconnect={onReconnect}
              onEdgeContextMenu={(event, edge) => {
                event.preventDefault();
                const link = (edge.data as { link?: EditLink } | undefined)?.link || null;
                setSelectedLink(link);
                setSelectedId(null);
                setMenu({ x: event.clientX, y: event.clientY, link });
              }}
              onNodeContextMenu={(event, node) => {
                event.preventDefault();
                if (node.type !== "card") return;
                setSelectedId(node.id);
                setSelectedLink(null);
                setMenu({ x: event.clientX, y: event.clientY, itemId: node.id });
              }}
              onPaneContextMenu={(event) => {
                event.preventDefault();
                setMenu({ x: event.clientX, y: event.clientY });
              }}
            />
          </ReactFlowProvider>
        </div>
        {drawerFields.length ? (
          <Drawer
            title={drawerTitle}
            fields={drawerFields}
            actions={drawerActions}
            onClose={() => {
              setSelectedId(null);
              setSelectedLink(null);
            }}
            onJump={(id) => {
              setSelectedLink(null);
              setSelectedId(id);
            }}
          />
        ) : null}
      </div>
      {picker ? (
        <div className="thread-dialog" role="dialog" aria-label="Pick a link type">
          <h2>Allowed types</h2>
          {pickerChoices.length ? (
            pickerChoices.map((row) => (
              <button key={row.spec.id} type="button" onClick={() => pickType(row.spec, row.from, row.to)}>
                {row.spec.label} ({row.spec.id})
              </button>
            ))
          ) : (
            <p>No allowed type for these two items.</p>
          )}
          <button type="button" className="secondary" onClick={() => setPicker(null)}>
            Cancel
          </button>
        </div>
      ) : null}
      {savePreview ? (
        <div className="thread-dialog" role="dialog" aria-label="Save writes">
          <h2>Save writes</h2>
          <ul>
            {savePreview.map((row, index) => (
              <li key={`${row.action}-${row.from}-${row.type}-${row.to}-${index}`}>
                {row.action} {row.from} {row.type} {row.to} → {row.where}
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => void confirmSave()}>
            Write
          </button>
          <button type="button" className="secondary" onClick={() => setSavePreview(null)}>
            Cancel
          </button>
        </div>
      ) : null}
      {customOpen ? (
        <div className="thread-dialog" role="dialog" aria-label="Custom link types">
          <h2>Your own link types</h2>
          <label>Id <input value={customForm.id} onChange={(e) => setCustomForm({ ...customForm, id: e.target.value })} /></label>
          <label>Name <input value={customForm.label} onChange={(e) => setCustomForm({ ...customForm, label: e.target.value })} /></label>
          <label>Reverse <input value={customForm.reverse} onChange={(e) => setCustomForm({ ...customForm, reverse: e.target.value })} /></label>
          <label>From <input value={customForm.from} onChange={(e) => setCustomForm({ ...customForm, from: e.target.value })} /></label>
          <label>To <input value={customForm.to} onChange={(e) => setCustomForm({ ...customForm, to: e.target.value })} /></label>
          <label>Out <input value={customForm.out} onChange={(e) => setCustomForm({ ...customForm, out: e.target.value })} /></label>
          <label>In <input value={customForm.inn} onChange={(e) => setCustomForm({ ...customForm, inn: e.target.value })} /></label>
          <label>Direction
            <select value={customForm.flow} onChange={(e) => setCustomForm({ ...customForm, flow: e.target.value })}>
              <option value="none">none</option>
              <option value="forward">forward</option>
              <option value="reverse">reverse</option>
            </select>
          </label>
          <label>Colour <input value={customForm.colour} onChange={(e) => setCustomForm({ ...customForm, colour: e.target.value })} /></label>
          <button type="button" onClick={() => void saveCustomType()}>Save type</button>
          <button type="button" className="secondary" onClick={() => setCustomOpen(false)}>Cancel</button>
        </div>
      ) : null}
      {menu ? (
        <div className="thread-menu" style={{ left: menu.x, top: menu.y }} role="menu">
          {menu.link && editing ? (
            <>
              {canRetype(typeMap.get(menu.link.type)) ? (
                <button type="button" onClick={() => { setPicker({ from: menu.link!.from_id, to: menu.link!.to_id, mode: "retype", link: menu.link! }); setMenu(null); }}>Retype</button>
              ) : null}
              {canReverse(typeMap.get(menu.link.type), menu.link, itemMap) && canRetype(typeMap.get(menu.link.type)) ? (
                <button type="button" onClick={() => { pushDraft(draftFromLink("reverse", menu.link!)); setMenu(null); }}>Reverse</button>
              ) : null}
              {canHide(typeMap.get(menu.link.type), menu.link.type) ? (
                <button type="button" onClick={() => { pushDraft(draftFromLink("hide", menu.link!)); setMenu(null); }}>Hide</button>
              ) : null}
              {canDelete(typeMap.get(menu.link.type), menu.link) ? (
                <button type="button" onClick={() => { pushDraft(draftFromLink("delete", menu.link!)); setMenu(null); }}>Delete</button>
              ) : null}
              <button type="button" onClick={() => { setClipboard([menu.link!]); setMenu(null); }}>Copy</button>
            </>
          ) : null}
          {editing ? <button type="button" onClick={() => { pasteClipboard(); setMenu(null); }}>Paste</button> : null}
          <button type="button" onClick={() => setMenu(null)}>Close</button>
        </div>
      ) : null}
    </div>
  );
}
