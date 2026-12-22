import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Handle,
  MarkerType,
  Position,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
  type NodeMouseHandler,
  type EdgeMouseHandler,
  type NodeTypes,
} from "@xyflow/react";
import { api } from "../api";
import { AidCanvas } from "../canvas/AidCanvas";
import { itemDrawerFields, linkDrawerFields } from "./drawers";
import { edgeMoves, highlightItem, highlightLink, linkKey } from "./flow";
import { cardPosition, groupByLane, laneOffset, laneSize, type LaneGroup } from "./lanes";
import type { DrawerField, ThreadItem, ThreadLink, ThreadPayload } from "./types";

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
  onToggleLane,
  onNodeClick,
  onEdgeClick,
  onPaneClick,
}: {
  groups: LaneGroup[];
  links: ThreadLink[];
  highlight: { nodes: Set<string>; edges: Set<string> } | null;
  selectedId: string | null;
  selectedLink: string | null;
  reduced: boolean;
  onToggleLane: (id: string) => void;
  onNodeClick: NodeMouseHandler;
  onEdgeClick: EdgeMouseHandler;
  onPaneClick: () => void;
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
          data: { item, dim, lit },
          selected: item.id === selectedId,
          draggable: false,
          connectable: false,
        });
      });
    });
    return next;
  }, [groups, highlight, onToggleLane, selectedId]);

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
      next.push({
        id: key,
        source,
        target,
        label: link.label,
        animated: moves,
        selected: key === selectedLink,
        markerEnd: flow === "none" ? undefined : { type: MarkerType.ArrowClosed, color: edgeColour(link) },
        style: {
          stroke: edgeColour(link),
          strokeWidth: thick ? 4 : lit ? 2.5 : link.type === "blocks" && link.waiting ? 3 : 1.5,
          strokeDasharray: flow === "none" || link.look?.line === "dotted" ? "6 4" : link.state === "proposed" ? "4 3" : undefined,
          opacity: dim ? 0.18 : 1,
        },
        data: { link },
      });
    }
    return next;
  }, [highlight, links, reduced, selectedLink, visibleIds]);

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
      fitView
      minZoom={0.35}
      maxZoom={1.6}
      nodesDraggable={false}
      nodesConnectable={false}
      edgesReconnectable={false}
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
  onClose,
  onJump,
}: {
  title: string;
  fields: DrawerField[];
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
    </aside>
  );
}

export function DigitalThread() {
  const [payload, setPayload] = useState<ThreadPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<string[] | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedLink, setSelectedLink] = useState<ThreadLink | null>(null);
  const [reduced, setReduced] = useState(prefersReducedMotion);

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

  const groups = useMemo(() => {
    if (!payload) return [];
    return groupByLane(payload.items, payload.lanes, collapsed, filter);
  }, [payload, collapsed, filter]);

  const highlight = useMemo(() => {
    if (!payload) return null;
    if (selectedLink) return highlightLink(selectedLink, payload.links, payload.types);
    if (selectedId) return highlightItem(selectedId, payload.links, payload.types);
    return null;
  }, [payload, selectedId, selectedLink]);

  const selectedItem = payload?.items.find((item) => item.id === selectedId) || null;
  const drawerFields = selectedLink
    ? linkDrawerFields(selectedLink, payload?.types.find((row) => row.id === selectedLink.type))
    : selectedItem
      ? itemDrawerFields(selectedItem)
      : [];
  const drawerTitle = selectedLink ? selectedLink.label : selectedItem ? selectedItem.title : "";

  const onToggleLane = useCallback((id: string) => {
    setCollapsed((current) => ({ ...current, [id]: !current[id] }));
  }, []);

  const onNodeClick: NodeMouseHandler = (_event, node) => {
    if (node.type !== "card") return;
    setSelectedLink(null);
    setSelectedId(node.id);
  };

  const onEdgeClick: EdgeMouseHandler = (_event, edge) => {
    const link = (edge.data as { link?: ThreadLink } | undefined)?.link;
    if (!link) return;
    setSelectedId(null);
    setSelectedLink(link);
  };

  function toggleFilter(id: string) {
    setFilter((current) => {
      if (current && current.length === 1 && current[0] === id) return null;
      return [id];
    });
  }

  return (
    <div className="pane-body thread-pane">
      <div className="chart-panel thread-toolbar">
        <span className="chart-hint">Read-only. Lane order is display order.</span>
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
              links={payload?.links || []}
              highlight={highlight}
              selectedId={selectedId}
              selectedLink={selectedLink ? linkKey(selectedLink) : null}
              reduced={reduced}
              onToggleLane={onToggleLane}
              onNodeClick={onNodeClick}
              onEdgeClick={onEdgeClick}
              onPaneClick={() => {
                setSelectedId(null);
                setSelectedLink(null);
              }}
            />
          </ReactFlowProvider>
        </div>
        {drawerFields.length ? (
          <Drawer
            title={drawerTitle}
            fields={drawerFields}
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
    </div>
  );
}
