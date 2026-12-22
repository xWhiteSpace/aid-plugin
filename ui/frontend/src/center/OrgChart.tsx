import { useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  addEdge,
  applyNodeChanges,
  reconnectEdge,
  useEdgesState,
  getNodesBounds,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type NodeChange,
  type NodeMouseHandler,
  type NodeTypes,
  type OnReconnect,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  applyParent,
  clearParents,
  connectionError,
  inferDirection,
  mergePositions,
  orgToFlow,
  stampPositions,
  type FlowOrgData,
  type FlowOrgNode,
  type RankDir,
} from "../org/layout";
import { ChartActionsProvider, NodeTag, type FlowCommand } from "./chartActions";
import { centerSelection, type ChartFlow } from "./chartViewport";
import { icons } from "../icons";
import type { Engineer, Issue, OrgNode } from "../types";

function handleEnds(direction: RankDir) {
  if (direction === "TB") return { target: Position.Top, source: Position.Bottom };
  return { target: Position.Left, source: Position.Right };
}

function DeptNode({ data, selected }: { data: FlowOrgData; selected?: boolean }) {
  const ends = handleEnds(data.direction);
  return (
    <div className={`org-node department${selected ? " selected" : ""}`}>
      <NodeTag label={data.label} />
      <Handle type="target" position={ends.target} />
      {data.label}
      <Handle type="source" position={ends.source} />
    </div>
  );
}

function RoleNode({ data, selected }: { data: FlowOrgData; selected?: boolean }) {
  const ends = handleEnds(data.direction);
  return (
    <div className={`org-node role${selected ? " selected" : ""}`}>
      <NodeTag label={data.label} />
      <Handle type="target" position={ends.target} />
      <strong>{data.label}</strong>
      <div className="org-meta">{data.description || data.engineerId}</div>
      <Handle type="source" position={ends.source} />
    </div>
  );
}

function DeliverableNode({ data, selected }: { data: FlowOrgData; selected?: boolean }) {
  const ends = handleEnds(data.direction);
  return (
    <div className={`org-node deliverable${selected ? " selected" : ""}`}>
      <NodeTag label={data.label} />
      <Handle type="target" position={ends.target} />
      <div>
        {data.issueNumber ? `#${data.issueNumber} ` : ""}
        {data.label}
      </div>
      <Handle type="source" position={ends.source} />
    </div>
  );
}

const nodeTypes = {
  department: DeptNode,
  role: RoleNode,
  deliverable: DeliverableNode,
} satisfies NodeTypes;

type Props = {
  nodes: OrgNode[];
  engineers?: Engineer[];
  issues: Issue[];
  selectedId?: string | null;
  onSelect: (id: string) => void;
  onAttach: (issue: Issue, parentId: string) => void;
  onCommit: (nodes: OrgNode[]) => Promise<void>;
  saving?: boolean;
  onEdit?: (engineerId: string) => void;
  onTag: (label: string) => void;
  flowCommand?: FlowCommand | null;
  flowTick?: number;
  interactive?: boolean;
};

function signature(nodes: OrgNode[]) {
  return nodes
    .map((node) => `${node.id}:${node.parentId ?? ""}:${Math.round(node.x ?? 0)}:${Math.round(node.y ?? 0)}`)
    .join("|");
}

function ChartCanvas({
  rfNodes,
  rfEdges,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onReconnect,
  isValidConnection,
  onNodeDragStop,
  onNodeClick,
  onEdgeClick,
  onPaneClick,
  fitGeneration,
  flowCommand,
  flowTick,
  interactive,
  focus,
  drawerOpen,
}: {
  rfNodes: FlowOrgNode[];
  rfEdges: Edge[];
  onNodesChange: (changes: NodeChange<FlowOrgNode>[]) => void;
  onEdgesChange: ReturnType<typeof useEdgesState>[2];
  onConnect: (connection: Connection) => void;
  onReconnect: OnReconnect;
  isValidConnection: (connection: Connection | Edge) => boolean;
  onNodeDragStop: () => void;
  onNodeClick: NodeMouseHandler;
  onEdgeClick: (edge: Edge) => void;
  onPaneClick: () => void;
  fitGeneration: number;
  flowCommand?: FlowCommand | null;
  flowTick?: number;
  interactive?: boolean;
  focus: { kind: "node" | "edge"; id: string } | null;
  drawerOpen: boolean;
}) {
  const flow = useReactFlow();
  const flowRef = useRef(flow);
  const nodesRef = useRef(rfNodes);
  const { setViewport, zoomIn, zoomOut, fitView } = flow;
  flowRef.current = flow;
  nodesRef.current = rfNodes;

  useEffect(() => {
    if (!flowTick || !flowCommand) return;
    if (flowCommand === "zoomIn") void zoomIn();
    if (flowCommand === "zoomOut") void zoomOut();
    if (flowCommand === "fitView") void fitView({ padding: 0.2 });
  }, [flowTick, flowCommand, zoomIn, zoomOut, fitView]);

  useEffect(() => {
    if (!nodesRef.current.length) return;
    const frame = window.requestAnimationFrame(() => {
      const pane = document.querySelector(".hierarchy-pane .react-flow");
      const width = pane instanceof HTMLElement ? pane.clientWidth : 800;
      const bounds = getNodesBounds(nodesRef.current);
      const zoom = 1;
      const x = (width - bounds.width * zoom) / 2 - bounds.x * zoom;
      const y = 16 - bounds.y * zoom;
      void setViewport({ x, y, zoom });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [fitGeneration, setViewport]);

  useEffect(() => {
    if (!focus || !drawerOpen) return;
    let inner = 0;
    const outer = window.requestAnimationFrame(() => {
      inner = window.requestAnimationFrame(() => {
        const shell = document.querySelector(".hierarchy-pane .chart-shell");
        centerSelection(flowRef.current as ChartFlow, shell instanceof HTMLElement ? shell : null, focus);
      });
    });
    return () => {
      window.cancelAnimationFrame(outer);
      window.cancelAnimationFrame(inner);
    };
  }, [focus, drawerOpen]);

  return (
    <ReactFlow
      nodes={rfNodes}
      edges={rfEdges}
      nodeTypes={nodeTypes}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onConnect={onConnect}
      onReconnect={onReconnect}
      onNodeDragStop={onNodeDragStop}
      onNodeClick={onNodeClick}
      onEdgeClick={(_event, edge) => onEdgeClick(edge)}
      onPaneClick={onPaneClick}
      isValidConnection={isValidConnection}
      defaultViewport={{ x: 16, y: 16, zoom: 1 }}
      minZoom={0.35}
      maxZoom={2}
      nodesDraggable={interactive !== false}
      nodesConnectable={interactive !== false}
      edgesReconnectable={interactive !== false}
      edgesFocusable
      elementsSelectable={interactive !== false}
      panOnScroll
      deleteKeyCode={["Backspace", "Delete"]}
      connectionRadius={32}
          connectionLineStyle={{ stroke: "rgba(168, 206, 255, 0.62)", strokeWidth: 1 }}
      proOptions={{ hideAttribution: true }}
      aria-label="Hierarchy chart"
    >
      <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} color="rgba(168, 206, 255, 0.32)" />
      <Controls showInteractive={false} />
      <MiniMap pannable zoomable position="bottom-right" bgColor="#0c2240" maskColor="rgba(6, 16, 32, 0.55)" nodeColor="#9ec4ff" />
    </ReactFlow>
  );
}

export function OrgChart({
  nodes,
  engineers = [],
  issues,
  selectedId,
  onSelect,
  onAttach,
  onCommit,
  saving,
  onEdit,
  onTag,
  flowCommand,
  flowTick,
  interactive = true,
}: Props) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [direction, setDirection] = useState<RankDir>(() => inferDirection(nodes) ?? "TB");
  const [notice, setNotice] = useState<string | null>(null);
  const [fitGeneration, setFitGeneration] = useState(0);
  const [restoreTick, setRestoreTick] = useState(0);
  const [rfNodes, setRfNodes] = useNodesState<FlowOrgNode>([]);
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [pickedEdge, setPickedEdge] = useState<string | null>(null);
  const positions = useRef(new Map<string, { x: number; y: number }>());
  const laidOutDir = useRef(direction);
  const draftRef = useRef(nodes);
  const savedSig = useRef("");
  const dirtyLayout = useRef(false);
  const onCommitRef = useRef(onCommit);
  const selectedRef = useRef(selectedId);
  const saveTimer = useRef<number | null>(null);
  const descriptionsRef = useRef<Record<string, string>>({});
  onCommitRef.current = onCommit;
  selectedRef.current = selectedId;
  descriptionsRef.current = Object.fromEntries(engineers.map((eng) => [eng.id, eng.description]));

  const structureKey = useMemo(
    () => nodes.map((node) => `${node.id}:${node.parentId ?? ""}:${node.type}:${node.label}:${node.kind ?? ""}:${node.issueNumber ?? ""}`).join("|"),
    [nodes],
  );
  const descriptionKey = useMemo(
    () => engineers.map((eng) => `${eng.id}:${eng.description}`).join("|"),
    [engineers],
  );
  const selected = nodes.find((node) => node.id === selectedId);
  const focus = useMemo(() => {
    if (pickedEdge) return { kind: "edge" as const, id: pickedEdge };
    if (selectedId) return { kind: "node" as const, id: selectedId };
    return null;
  }, [pickedEdge, selectedId]);

  useEffect(() => {
    draftRef.current = nodes;
    savedSig.current = signature(nodes);
  }, [nodes]);

  useEffect(() => {
    const source = draftRef.current;
    const keep = !dirtyLayout.current && (positions.current.size > 0 || source.some((node) => typeof node.x === "number"));
    const flow = orgToFlow(source, direction, descriptionsRef.current);
    const merged = mergePositions(flow.nodes, source, direction, positions.current, keep);
    const nextPositions = new Map<string, { x: number; y: number }>();
    for (const node of merged) nextPositions.set(node.id, node.position);
    positions.current = nextPositions;
    setRfNodes(merged.map((node) => ({ ...node, selected: node.id === selectedRef.current })));
    setRfEdges(flow.edges);
    if (laidOutDir.current !== direction) {
      laidOutDir.current = direction;
      setFitGeneration((current) => current + 1);
    }
    if (!dirtyLayout.current) return;
    dirtyLayout.current = false;
    const stamped = stampPositions(source, nextPositions);
    void persist(stamped);
  }, [structureKey, direction, descriptionKey, restoreTick, setRfNodes, setRfEdges]);

  useEffect(() => {
    setRfNodes((current) => current.map((node) => ({ ...node, selected: node.id === selectedId })));
  }, [selectedId, setRfNodes]);

  useEffect(() => {
    if (!nodes.length) return;
    setFitGeneration((current) => (current === 0 ? 1 : current));
  }, [nodes.length]);

  async function persist(next: OrgNode[]) {
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    if (signature(next) === savedSig.current) return;
    const previous = draftRef.current;
    draftRef.current = next;
    try {
      await onCommitRef.current(next);
      setNotice(null);
    } catch (err) {
      draftRef.current = previous;
      setNotice(err instanceof Error ? err.message : "Could not save hierarchy");
      setRestoreTick((tick) => tick + 1);
    }
  }

  function queueSave() {
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null;
      void persist(stampPositions(draftRef.current, positions.current));
    }, 350);
  }

  function onNodesChange(changes: NodeChange<FlowOrgNode>[]) {
    setRfNodes((current) => applyNodeChanges(changes, current));
    for (const change of changes) {
      if (change.type === "position" && change.position) positions.current.set(change.id, change.position);
    }
  }

  function onChartEdgesChange(changes: EdgeChange<Edge>[]) {
    const removed = new Set(changes.filter((change) => change.type === "remove").map((change) => change.id));
    const dropped = rfEdges.filter((edge) => removed.has(edge.id)).map((edge) => edge.target);
    onEdgesChange(changes);
    if (!dropped.length) return;
    void persist(stampPositions(clearParents(draftRef.current, dropped), positions.current));
  }

  const onNodeClick: NodeMouseHandler = (_event, node) => {
    setPickedEdge(null);
    setDrawerOpen(true);
    onSelect(node.id);
  };

  function rememberConnection(parentId: string, childId: string) {
    const reason = connectionError(draftRef.current, parentId, childId);
    if (reason) {
      setNotice(reason);
      return;
    }
    const next = stampPositions(applyParent(draftRef.current, parentId, childId), positions.current);
    setNotice(null);
    void persist(next);
  }

  function onConnect(connection: Connection) {
    if (!connection.source || !connection.target) return;
    const reason = connectionError(draftRef.current, connection.source, connection.target);
    if (reason) {
      setNotice(reason);
      return;
    }
    setRfEdges((edges) => {
      const withoutOld = edges.filter((edge) => edge.target !== connection.target);
      return addEdge(
        {
          ...connection,
          id: `${connection.source}-${connection.target}`,
          type: "smoothstep",
          reconnectable: true,
          style: { stroke: "rgba(168, 206, 255, 0.62)", strokeWidth: 1 },
        },
        withoutOld,
      );
    });
    rememberConnection(connection.source, connection.target);
  }

  const onReconnect: OnReconnect = (oldEdge, connection) => {
    if (!connection.source || !connection.target) return;
    let base = draftRef.current;
    if (oldEdge.target !== connection.target) base = clearParents(base, [oldEdge.target]);
    const reason = connectionError(base, connection.source, connection.target);
    if (reason) {
      setNotice(reason);
      setRestoreTick((tick) => tick + 1);
      return;
    }
    setRfEdges((edges) => reconnectEdge(oldEdge, connection, edges));
    const next = stampPositions(applyParent(base, connection.source, connection.target), positions.current);
    setNotice(null);
    void persist(next);
  };

  function isValidConnection(connection: Connection | Edge) {
    if (!connection.source || !connection.target) return false;
    const reason = connectionError(draftRef.current, connection.source, connection.target);
    if (reason) {
      setNotice((current) => (current === reason ? current : reason));
      return false;
    }
    return true;
  }

  function onDirection(next: RankDir) {
    if (next === direction) return;
    dirtyLayout.current = true;
    setDirection(next);
  }

  return (
    <ChartActionsProvider value={{ onTag }}>
    <div className="pane-body hierarchy-pane">
      <div className="chart-panel">
        <div className="seg" role="group" aria-label="Hierarchy direction">
          <button type="button" aria-pressed={direction === "TB"} onClick={() => onDirection("TB")}>
            Top to bottom
          </button>
          <button type="button" aria-pressed={direction === "LR"} onClick={() => onDirection("LR")}>
            Left to right
          </button>
        </div>
        <span className="chart-hint">Drag a handle to rewire. Select a line and press Delete to disconnect. Drag a card to place it.</span>
        {saving ? <span className="chart-hint">Saving…</span> : null}
        {notice ? (
          <span className="chart-alert" role="alert">
            {notice}
          </span>
        ) : null}
        {!nodes.length ? <span className="chart-hint">Hire an engineer or load GitHub issues to fill the chart.</span> : null}
      </div>
      <div className="chart">
        <div className="chart-shell">
          <ReactFlowProvider>
            <ChartCanvas
              rfNodes={rfNodes}
            rfEdges={rfEdges.map((edge) => {
              const hot = !!selectedId && (edge.source === selectedId || edge.target === selectedId);
              return {
                ...edge,
                animated: hot,
                style: hot ? { stroke: "#00e5ff", strokeWidth: 2 } : { stroke: "rgba(168, 206, 255, 0.62)", strokeWidth: 1 },
              };
            })}
              onNodesChange={onNodesChange}
              onEdgesChange={onChartEdgesChange}
              onConnect={onConnect}
              onReconnect={onReconnect}
              isValidConnection={isValidConnection}
              onNodeDragStop={queueSave}
              onNodeClick={onNodeClick}
              onEdgeClick={(edge) => {
                setPickedEdge(edge.id);
                setDrawerOpen(true);
              }}
              onPaneClick={() => {
                setPickedEdge(null);
                setDrawerOpen(false);
                onSelect("");
              }}
              fitGeneration={fitGeneration}
              flowCommand={flowCommand}
              flowTick={flowTick}
              interactive={interactive}
              focus={focus}
              drawerOpen={drawerOpen}
            />
          </ReactFlowProvider>
          {(selected || pickedEdge) && drawerOpen ? (
            <aside className="prop-drawer" aria-label="Properties">
              <div className="prop-drawer-head">
                <h2>Properties</h2>
                <button type="button" className="icon-btn" aria-label="Hide properties" onClick={() => setDrawerOpen(false)}>
                  {icons.hide}
                </button>
              </div>
              {selected ? (
                <>
                  <label>
                    Name
                    <input
                      defaultValue={selected.label}
                      key={selected.id}
                      onBlur={(event) => {
                        const label = event.target.value.trim();
                        if (!label || label === selected.label) return;
                        void onCommit(nodes.map((node) => (node.id === selected.id ? { ...node, label } : node)));
                      }}
                    />
                  </label>
                  <p>{selected.type}</p>
                  {selected.type === "role" && selected.engineerId && onEdit ? (
                    <button type="button" className="secondary" onClick={() => onEdit(selected.engineerId || "")}>
                      Edit engineer
                    </button>
                  ) : null}
                </>
              ) : null}
              {pickedEdge ? (
                <>
                  <p>{pickedEdge}</p>
                  <button
                    type="button"
                    className="danger"
                    onClick={() => {
                      const edge = rfEdges.find((item) => item.id === pickedEdge);
                      if (!edge) return;
                      void persist(stampPositions(clearParents(draftRef.current, [edge.target]), positions.current));
                      setPickedEdge(null);
                    }}
                  >
                    Delete edge
                  </button>
                </>
              ) : null}
            </aside>
          ) : null}
        </div>
      </div>
      <div className="composer-row chart-attach">
        <label htmlFor="attach-issue">Attach deliverable to selected role</label>
        <select
          id="attach-issue"
          disabled={!selected || selected.type !== "role" || saving}
          defaultValue=""
          onChange={(event) => {
            const num = Number(event.target.value);
            const issue = issues.find((item) => item.number === num);
            if (issue && selected) onAttach(issue, selected.id);
            event.target.value = "";
          }}
        >
          <option value="">Attach an issue</option>
          {issues.map((issue) => (
            <option key={issue.number} value={issue.number}>
              #{issue.number} {issue.title}
            </option>
          ))}
        </select>
      </div>
    </div>
    </ChartActionsProvider>
  );
}
