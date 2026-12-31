import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type MutableRefObject, type ReactNode, type RefObject } from "react";
import {
  Background,
  ConnectionMode,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  addEdge,
  applyNodeChanges,
  reconnectEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type NodeChange,
  type EdgeMouseHandler,
  type NodeMouseHandler,
  type NodeTypes,
  type OnConnectEnd,
  type OnReconnect,
  type Viewport,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  applyParent,
  clearParents,
  connectionError,
  hierarchyEdge,
  inferDirection,
  layoutGraph,
  mergePositions,
  collaboratesFlowEdges,
  orgToFlow,
  stampPositions,
  type FlowOrgData,
  type FlowOrgNode,
  type RankDir,
} from "../org/layout";
import { floatingEdgeTypes, withFlowingEdges } from "./floatingEdge";
import { NodePorts } from "./nodePorts";
import {
  applyLiveWorkRefresh,
  keepDraggedPositions,
  liveWorkBadge,
  positionsFromNodes,
} from "../org/chartRefresh";
import { mergeSavedOrg } from "../org/teamLayout";
import type { Engineer, Issue, OrgEdge, OrgNode } from "../types";
import { ChartActionsProvider, NodeTag, type FlowCommand } from "./chartActions";
import { centerSelection, type ChartFlow } from "./chartViewport";
import { PropertyDrawer } from "./PropertyDrawer";
import { ChartCardProvider, ChartCardShell } from "./chartCard";
import { ChartChrome, SHARED_FLOW } from "./chartChrome";
import { applyCardChrome } from "./chartDecorate";
import { hiddenByCollapse } from "./chartCollapse";
import { applyDepartmentGroups, positionsAbsolute } from "./chartGroups";
import { helperLinesFor, type HelperLines } from "./chartHelperLines";
import { cloneSnapshot, createHistory, pushHistory, redoHistory, undoHistory, type HistoryState } from "./chartHistory";
import { pastePlan, type CopyCard } from "./chartCopy";
import { canRemoveChartNode, removeKeepingChain } from "./chartChain";
import { useChartPeers, useChartSession } from "./useChartSession";
import { useChartKeys } from "./useChartKeys";

function DeptNode({ id, data, selected }: { id: string; data: FlowOrgData; selected?: boolean }) {
  return (
    <ChartCardShell id={id} selected={selected}>
      <div className={`org-node department${selected ? " selected" : ""}${data.grouped ? " grouped" : ""}`}>
        <NodePorts parentLimit />
        <NodeTag label={data.label} />
        {data.label}
      </div>
    </ChartCardShell>
  );
}

function RoleNode({ id, data, selected }: { id: string; data: FlowOrgData; selected?: boolean }) {
  return (
    <ChartCardShell id={id} selected={selected}>
      <div className={`org-node role${selected ? " selected" : ""}`}>
        <NodePorts parentLimit />
        <NodeTag label={data.label} />
        <strong>{data.label}</strong>
        <div className="org-meta">{data.description || data.engineerId}</div>
        {data.workBadge ? (
          <span className={`work-badge work-${data.workState || "open"}`}>{data.workBadge}</span>
        ) : null}
      </div>
    </ChartCardShell>
  );
}

function LeafNode({ id, data, selected }: { id: string; data: FlowOrgData; selected?: boolean }) {
  const kindClass = data.orgType === "deliverable" && data.kind ? ` kind-${data.kind}` : "";
  return (
    <ChartCardShell id={id} selected={selected}>
      <div className={`org-node ${data.orgType}${kindClass}${selected ? " selected" : ""}`}>
        <NodePorts parentLimit />
        <NodeTag label={data.label} />
        {data.kind ? <span className="kind-pill">{data.kind}</span> : null}
        <div>
          {data.issueNumber ? `#${data.issueNumber} ` : ""}
          {data.label}
        </div>
        {data.workBadge ? (
          <span className={`work-badge work-${data.workState || "open"}`}>{data.workBadge}</span>
        ) : null}
      </div>
    </ChartCardShell>
  );
}

const nodeTypes = {
  department: DeptNode,
  role: RoleNode,
  deliverable: LeafNode,
  stage: LeafNode,
  artifact: LeafNode,
} satisfies NodeTypes;

function withWorkBadge(
  node: FlowOrgNode,
  orgNodes: OrgNode[],
  issues: Issue[],
  selected: boolean,
): FlowOrgNode {
  const org = orgNodes.find((item) => item.id === node.id);
  const badge = org ? liveWorkBadge(org, orgNodes, issues) : null;
  return {
    ...node,
    selected,
    data: {
      ...node.data,
      workBadge: badge?.label,
      workState: badge?.state,
    },
  };
}

type Snapshot = {
  org: OrgNode[];
  positions: Array<[string, { x: number; y: number }]>;
};

type Props = {
  nodes: OrgNode[];
  orgEdges?: OrgEdge[];
  engineers?: Engineer[];
  issues: Issue[];
  selectedId?: string | null;
  onSelect: (id: string | null) => void;
  onAttach?: (issue: Issue, parentId: string) => void;
  onCommit: (nodes: OrgNode[]) => Promise<void>;
  onTag: (label: string) => void;
  onHire?: () => void;
  onEdit?: (id: string) => void;
  onDelete?: (id: string) => void;
  saving?: boolean;
  flowCommand?: FlowCommand | null;
  flowTick?: number;
  interactive?: boolean;
  onInteractiveChange?: (next: boolean) => void;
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
  onReconnectEnd,
  onConnectEnd,
  isValidConnection,
  onNodeDragStart,
  onNodeDrag,
  onNodeDragStop,
  onNodeClick,
  onNodeDoubleClick,
  onEdgeClick,
  onPaneClick,
  onNodeContextMenu,
  onEdgeContextMenu,
  onPaneContextMenu,
  onMoveEnd,
  fitGeneration,
  flowCommand,
  flowTick,
  interactive,
  onInteractiveChange,
  picked,
  drawerOpen,
  shellRef,
  snap,
  savedViewport,
  chrome,
  reconnectOk,
}: {
  rfNodes: FlowOrgNode[];
  rfEdges: Edge[];
  onNodesChange: (changes: NodeChange<FlowOrgNode>[]) => void;
  onEdgesChange: ReturnType<typeof useEdgesState>[2];
  onConnect: (connection: Connection) => void;
  onReconnect: OnReconnect;
  onReconnectEnd: (event: globalThis.MouseEvent | TouchEvent, edge: Edge) => void;
  onConnectEnd: OnConnectEnd;
  isValidConnection: (connection: Connection | Edge) => boolean;
  onNodeDragStart: () => void;
  onNodeDrag: (_event: unknown, node: FlowOrgNode) => void;
  onNodeDragStop: () => void;
  onNodeClick: NodeMouseHandler;
  onNodeDoubleClick: NodeMouseHandler;
  onEdgeClick: EdgeMouseHandler;
  onPaneClick: () => void;
  onNodeContextMenu: NodeMouseHandler;
  onEdgeContextMenu: EdgeMouseHandler;
  onPaneContextMenu: (event: MouseEvent | globalThis.MouseEvent) => void;
  onMoveEnd: (event: unknown, viewport: Viewport) => void;
  fitGeneration: number;
  flowCommand?: FlowCommand | null;
  flowTick?: number;
  interactive: boolean;
  onInteractiveChange?: (next: boolean) => void;
  picked: { kind: "node" | "edge"; id: string } | null;
  drawerOpen: boolean;
  shellRef: RefObject<HTMLDivElement | null>;
  snap: boolean;
  savedViewport?: Viewport;
  chrome: ReactNode;
  reconnectOk: MutableRefObject<boolean>;
}) {
  const flow = useReactFlow();
  const { fitView, zoomIn, zoomOut, setViewport } = flow;
  const flowRef = useRef(flow);
  flowRef.current = flow;
  const restored = useRef(false);
  const savedViewportRef = useRef(savedViewport);
  savedViewportRef.current = savedViewport;

  useEffect(() => {
    if (!rfNodes.length) return;
    if (!restored.current) {
      restored.current = true;
      if (savedViewportRef.current) {
        void setViewport(savedViewportRef.current);
        return;
      }
    }
    const frame = window.requestAnimationFrame(() => {
      void fitView({ padding: 0.16, minZoom: 0.35, maxZoom: 1 });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [fitGeneration, fitView, rfNodes.length, setViewport]);

  useEffect(() => {
    if (!flowTick || !flowCommand) return;
    if (flowCommand === "zoomIn") void zoomIn();
    if (flowCommand === "zoomOut") void zoomOut();
    if (flowCommand === "fitView") void fitView({ padding: 0.2 });
  }, [flowTick, flowCommand, zoomIn, zoomOut, fitView]);

  useEffect(() => {
    if (!picked || !drawerOpen) return;
    let inner = 0;
    const outer = window.requestAnimationFrame(() => {
      inner = window.requestAnimationFrame(() => {
        centerSelection(flowRef.current as ChartFlow, shellRef.current, picked);
      });
    });
    return () => {
      window.cancelAnimationFrame(outer);
      window.cancelAnimationFrame(inner);
    };
  }, [picked, drawerOpen, shellRef]);

  return (
    <ReactFlow
      nodes={rfNodes}
      edges={rfEdges}
      nodeTypes={nodeTypes}
      edgeTypes={floatingEdgeTypes}
      connectionMode={ConnectionMode.Loose}
      defaultEdgeOptions={{ type: "floating" }}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onConnect={onConnect}
      onReconnect={(oldEdge, connection) => {
        reconnectOk.current = true;
        onReconnect(oldEdge, connection);
      }}
      onReconnectStart={() => {
        reconnectOk.current = false;
      }}
      onReconnectEnd={onReconnectEnd}
      onConnectEnd={onConnectEnd}
      onNodeDragStart={onNodeDragStart}
      onNodeDrag={onNodeDrag}
      onNodeDragStop={onNodeDragStop}
      onNodeClick={onNodeClick}
      onNodeDoubleClick={onNodeDoubleClick}
      onEdgeClick={onEdgeClick}
      onPaneClick={onPaneClick}
      onNodeContextMenu={onNodeContextMenu}
      onEdgeContextMenu={onEdgeContextMenu}
      onPaneContextMenu={onPaneContextMenu}
      onMoveEnd={onMoveEnd}
      isValidConnection={isValidConnection}
      snapToGrid={snap}
      nodesDraggable={interactive}
      nodesConnectable={interactive}
      edgesReconnectable={interactive}
      elementsSelectable={interactive}
      aria-label="Hierarchy chart"
      {...SHARED_FLOW}
    >
      <Background color="rgba(168, 206, 255, 0.32)" />
      <Controls onInteractiveChange={onInteractiveChange} />
      {chrome}
    </ReactFlow>
  );
}

export function OrgChart({
  nodes,
  orgEdges = [],
  engineers = [],
  issues,
  selectedId,
  onSelect,
  onAttach,
  onCommit,
  onTag,
  onHire,
  onEdit,
  onDelete,
  saving,
  flowCommand,
  flowTick,
  interactive = true,
  onInteractiveChange,
}: Props) {
  const session = useChartSession("hierarchy");
  const mergedNodes = useMemo(() => mergeSavedOrg(nodes, engineers), [nodes, engineers]);
  const liveNodes = useMemo(() => applyLiveWorkRefresh(mergedNodes, issues), [mergedNodes, issues]);
  const [direction, setDirection] = useState<RankDir>(() => inferDirection(liveNodes) ?? "TB");
  const [notice, setNotice] = useState<string | null>(null);
  const [fitGeneration, setFitGeneration] = useState(0);
  const [restoreTick, setRestoreTick] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [picked, setPicked] = useState<{ kind: "node" | "edge"; id: string } | null>(null);
  const [helperLines, setHelperLines] = useState<HelperLines | null>(null);
  const [, setHistory] = useState<HistoryState<Snapshot>>(() => createHistory({ org: liveNodes, positions: [] }));
  const clipboard = useRef<CopyCard[]>([]);
  const shellRef = useRef<HTMLDivElement>(null);
  const [rfNodes, setRfNodes] = useNodesState<FlowOrgNode>([]);
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const positions = useRef(new Map<string, { x: number; y: number }>());
  const laidOutDir = useRef(direction);
  const draftRef = useRef(liveNodes);
  const savedSig = useRef("");
  const dirtyLayout = useRef(false);
  const onCommitRef = useRef(onCommit);
  const pickedRef = useRef(picked);
  const saveTimer = useRef<number | null>(null);
  const descriptionsRef = useRef<Record<string, string>>({});
  const issuesRef = useRef(issues);
  const nodesRef = useRef(liveNodes);
  const rfNodesRef = useRef(rfNodes);
  const reconnectOk = useRef(true);
  onCommitRef.current = onCommit;
  pickedRef.current = picked;
  descriptionsRef.current = Object.fromEntries(engineers.map((eng) => [eng.id, eng.description]));
  issuesRef.current = issues;
  nodesRef.current = liveNodes;
  rfNodesRef.current = rfNodes;

  const structureKey = useMemo(
    () => [
      liveNodes.map((node) => `${node.id}:${node.parentId ?? ""}:${node.type}:${node.label}:${node.kind ?? ""}:${node.issueNumber ?? ""}`).join("|"),
      orgEdges.filter((edge) => edge.relationship === "collaborates").map((edge) => edge.id).join("|"),
    ].join("::"),
    [liveNodes, orgEdges],
  );
  const descriptionKey = useMemo(
    () => engineers.map((eng) => `${eng.id}:${eng.description}`).join("|"),
    [engineers],
  );
  const issueKey = useMemo(
    () => issues.map((issue) => `${issue.number}:${issue.state}:${issue.title}`).join("|"),
    [issues],
  );
  const selected = liveNodes.find((node) => node.id === selectedId || node.engineerId === selectedId);
  const collapsed = session.local.collapsed;

  const publishPeers = useChartPeers("hierarchy", session.sender, (remote) => {
    for (const [id, pos] of Object.entries(remote)) positions.current.set(id, pos);
    setRfNodes((current) =>
      current.map((node) => {
        const abs = remote[node.id];
        return abs && !node.parentId ? { ...node, position: abs } : node;
      }),
    );
  });

  function snapshotNow(): Snapshot {
    return {
      org: cloneSnapshot(draftRef.current),
      positions: [...positions.current.entries()],
    };
  }

  function rememberHistory() {
    setHistory((current) => pushHistory(current, snapshotNow()));
  }

  useEffect(() => {
    const kept = keepDraggedPositions(liveNodes, positions.current);
    draftRef.current = kept;
    savedSig.current = signature(liveNodes);
    if (!positions.current.size) positions.current = positionsFromNodes(kept);
  }, [liveNodes]);

  useEffect(() => {
    const source = keepDraggedPositions(draftRef.current, positions.current);
    const hidden = hiddenByCollapse(source, collapsed);
    const visible = source.filter((node) => !hidden.has(node.id));
    const keep = !dirtyLayout.current && (positions.current.size > 0 || source.some((node) => typeof node.x === "number"));
    const flow = orgToFlow(visible, direction, descriptionsRef.current);
    const merged = mergePositions(flow.nodes, visible, direction, positions.current, keep);
    const grouped = applyDepartmentGroups(applyCardChrome(merged, session.local.sizes), visible);
    const nextPositions = new Map<string, { x: number; y: number }>();
    for (const [id, pos] of positionsAbsolute(grouped)) nextPositions.set(id, pos);
    positions.current = nextPositions;
    setRfNodes((current) => {
      const keep = new Set(current.filter((node) => node.selected).map((node) => node.id));
      if (pickedRef.current?.kind === "node" && keep.size <= 1) {
        keep.clear();
        keep.add(pickedRef.current.id);
      }
      return grouped.map((node) => withWorkBadge(node, source, issuesRef.current, keep.has(node.id)));
    });
    setRfEdges(withFlowingEdges([
      ...flow.edges.filter((edge) => !hidden.has(edge.source) && !hidden.has(edge.target)),
      ...collaboratesFlowEdges(orgEdges, new Set(visible.map((node) => node.id))),
    ], pickedRef.current, session.local.edgeShape));
    if (laidOutDir.current !== direction) {
      laidOutDir.current = direction;
      setFitGeneration((current) => current + 1);
    }
    if (!dirtyLayout.current) return;
    dirtyLayout.current = false;
    const stamped = stampPositions(source, nextPositions);
    void persist(stamped);
  }, [structureKey, direction, descriptionKey, restoreTick, collapsed, session.local.sizes, session.local.edgeShape, orgEdges, setRfNodes, setRfEdges]);

  useEffect(() => {
    setRfNodes((current) =>
      current.map((node) => {
        const pos = positions.current.get(node.id);
        const placed = pos && !node.parentId ? { ...node, position: pos } : node;
        return withWorkBadge(
          placed,
          nodesRef.current,
          issues,
          Boolean(node.selected),
        );
      }),
    );
  }, [issueKey, issues, setRfNodes]);

  useEffect(() => {
    setRfEdges((current) => withFlowingEdges(current, picked, session.local.edgeShape));
  }, [picked, session.local.edgeShape, setRfEdges]);

  useEffect(() => {
    if (!liveNodes.length) return;
    setFitGeneration((current) => (current === 0 ? 1 : current));
  }, [liveNodes.length]);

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
      savedSig.current = signature(next);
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

  function syncAbsolute(nodesNow: FlowOrgNode[]) {
    for (const [id, pos] of positionsAbsolute(nodesNow)) positions.current.set(id, pos);
  }

  function onNodesChange(changes: NodeChange<FlowOrgNode>[]) {
    setRfNodes((current) => {
      const next = applyNodeChanges(changes, current);
      syncAbsolute(next);
      return next;
    });
  }

  function deleteEdgeById(id: string) {
    const edge = rfEdges.find((item) => item.id === id);
    if (!edge) return;
    rememberHistory();
    setRfEdges((edges) => edges.filter((item) => item.id !== id));
    if ((edge.data as { relationship?: string } | undefined)?.relationship === "collaborates") return;
    void persist(stampPositions(clearParents(draftRef.current, [edge.target]), positions.current));
  }

  function onChartEdgesChange(changes: EdgeChange<Edge>[]) {
    const removed = new Set(changes.filter((change) => change.type === "remove").map((change) => change.id));
    const dropped = rfEdges.filter((edge) => removed.has(edge.id) && (edge.data as { relationship?: string } | undefined)?.relationship !== "collaborates").map((edge) => edge.target);
    onEdgesChange(changes);
    if (!dropped.length) return;
    rememberHistory();
    void persist(stampPositions(clearParents(draftRef.current, dropped), positions.current));
  }

  const onNodeClick: NodeMouseHandler = (event, node) => {
    if (!event.shiftKey) {
      setRfNodes((current) => current.map((item) => ({ ...item, selected: item.id === node.id })));
    }
    setPicked({ kind: "node", id: node.id });
    setDrawerOpen(true);
    session.setMenu(null);
    const engineerId = (node.data as FlowOrgData).engineerId;
    onSelect(engineerId || node.id);
  };

  const onNodeDoubleClick: NodeMouseHandler = (_event, node) => {
    const engineerId = (node.data as FlowOrgData).engineerId;
    if (engineerId && onEdit) onEdit(engineerId);
    else {
      setPicked({ kind: "node", id: node.id });
      setDrawerOpen(true);
    }
  };

  const onEdgeClick: EdgeMouseHandler = (_event, edge) => {
    setPicked({ kind: "edge", id: edge.id });
    setDrawerOpen(true);
    session.setMenu(null);
  };

  const selectedNode = rfNodes.find((node) => node.id === picked?.id);
  const selectedEdge = rfEdges.find((edge) => edge.id === picked?.id);

  function clearSelection() {
    setPicked(null);
    setDrawerOpen(false);
    session.setMenu(null);
    setRfNodes((current) => current.map((node) => (node.selected ? { ...node, selected: false } : node)));
    onSelect(null);
  }

  function rememberConnection(parentId: string, childId: string) {
    const reason = connectionError(draftRef.current, parentId, childId);
    if (reason) {
      setNotice(reason);
      return;
    }
    rememberHistory();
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
      const child = draftRef.current.find((node) => node.id === connection.target);
      return addEdge(hierarchyEdge(connection.source, child ?? { id: connection.target, type: "role" }), withoutOld);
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
    rememberHistory();
    const child = base.find((node) => node.id === connection.target);
    setRfEdges((edges) =>
      reconnectEdge(oldEdge, connection, edges).map((edge) =>
        edge.source === connection.source && edge.target === connection.target
          ? { ...edge, ...hierarchyEdge(connection.source, child ?? { id: connection.target, type: "role" }), id: edge.id }
          : edge,
      ),
    );
    const next = stampPositions(applyParent(base, connection.source, connection.target), positions.current);
    setNotice(null);
    void persist(next);
  };

  function onReconnectEnd(_event: globalThis.MouseEvent | TouchEvent, edge: Edge) {
    if (!reconnectOk.current) deleteEdgeById(edge.id);
    reconnectOk.current = true;
  }

  const onConnectEnd: OnConnectEnd = (_event, state) => {
    if (state.toNode || state.isValid) return;
    onHire?.();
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
    rememberHistory();
    dirtyLayout.current = true;
    setDirection(next);
  }

  function tidy() {
    rememberHistory();
    const source = draftRef.current;
    const flow = orgToFlow(source, direction, descriptionsRef.current);
    const laid = layoutGraph(flow.nodes, flow.edges, direction);
    const nextPositions = new Map(laid.nodes.map((node) => [node.id, node.position]));
    positions.current = nextPositions;
    dirtyLayout.current = true;
    setRestoreTick((tick) => tick + 1);
    setFitGeneration((current) => current + 1);
  }

  function applySnapshot(snap: Snapshot) {
    draftRef.current = snap.org;
    positions.current = new Map(snap.positions);
    setRestoreTick((tick) => tick + 1);
    void persist(stampPositions(snap.org, positions.current));
  }

  function undo() {
    setHistory((current) => {
      const next = undoHistory(current);
      if (next !== current) applySnapshot(next.present);
      return next;
    });
  }

  function redo() {
    setHistory((current) => {
      const next = redoHistory(current);
      if (next !== current) applySnapshot(next.present);
      return next;
    });
  }

  function selectedCards(): CopyCard[] {
    const ids = new Set(rfNodes.filter((node) => node.selected).map((node) => node.id));
    if (picked?.kind === "node") ids.add(picked.id);
    return draftRef.current
      .filter((node) => ids.has(node.id))
      .map((node) => {
        const engineer = engineers.find((row) => row.id === node.engineerId);
        const pos = positions.current.get(node.id);
        return {
          id: node.id,
          type: node.type,
          label: node.label,
          engineerId: node.engineerId,
          source: engineer?.source,
          parentId: node.parentId,
          x: pos?.x ?? node.x ?? 0,
          y: pos?.y ?? node.y ?? 0,
        };
      });
  }

  function copySelected() {
    clipboard.current = selectedCards();
  }

  function pasteCopied() {
    const plan = pastePlan(clipboard.current, draftRef.current.map((node) => node.id));
    if (plan.notices.length) setNotice(plan.notices.join(" "));
    if (plan.hireNeeded) onHire?.();
    if (!plan.layoutCopies.length) return;
    rememberHistory();
    const added: OrgNode[] = plan.layoutCopies.map((card) => ({
      id: card.id,
      type: (card.type as OrgNode["type"]) || "department",
      label: card.label || card.id,
      parentId: card.parentId,
      x: card.x,
      y: card.y,
    }));
    for (const card of plan.layoutCopies) {
      if (typeof card.x === "number" && typeof card.y === "number") positions.current.set(card.id, { x: card.x, y: card.y });
    }
    void persist(stampPositions([...draftRef.current, ...added], positions.current));
    setRestoreTick((tick) => tick + 1);
  }

  function deleteSelectedCards() {
    const cards = selectedCards();
    if (!cards.length) return;
    rememberHistory();
    let next = draftRef.current;
    for (const card of cards) {
      const node = next.find((item) => item.id === card.id);
      const gate = canRemoveChartNode(node, engineers);
      if (!gate.ok) {
        setNotice(gate.reason || "That card stays on the chart.");
        if (gate.openDelete && node?.engineerId) onDelete?.(node.engineerId);
        continue;
      }
      next = removeKeepingChain(next, card.id);
    }
    void persist(stampPositions(next, positions.current));
    setRestoreTick((tick) => tick + 1);
  }

  useChartKeys({
    enabled: () => Boolean(shellRef.current && shellRef.current.getBoundingClientRect().width > 0),
    onFind: () => window.dispatchEvent(new CustomEvent("aid-chart-find", { detail: "hierarchy" })),
    onSelectAll: () => setRfNodes((current) => current.map((node) => ({ ...node, selected: true }))),
    onUndo: undo,
    onRedo: redo,
    onCopy: copySelected,
    onPaste: pasteCopied,
    onDuplicate: () => {
      copySelected();
      pasteCopied();
    },
    onFitSelection: () => fitSelection(),
    onShortcuts: () => session.setShortcutsOpen(!session.shortcutsOpen),
    onEscape: () => {
      if (session.menu || session.shortcutsOpen || document.querySelector(".chart-find-pop, .chart-more-menu, .chart-shortcuts")) {
        session.setMenu(null);
        session.setShortcutsOpen(false);
        return;
      }
      if (document.querySelector(".side-drawer")) return;
      setPicked(null);
      setDrawerOpen(false);
      setRfNodes((current) => current.map((node) => (node.selected ? { ...node, selected: false } : node)));
      onSelect(null);
    },
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Backspace" && event.key !== "Delete") return;
      if (event.target instanceof HTMLElement && ["INPUT", "TEXTAREA"].includes(event.target.tagName)) return;
      if (picked?.kind === "edge") return;
      if (!rfNodes.some((node) => node.selected) && picked?.kind !== "node") return;
      event.preventDefault();
      deleteSelectedCards();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const fitSelection = useCallback(() => {
    const ids = rfNodes.filter((node) => node.selected).map((node) => ({ id: node.id }));
    const target = ids.length ? ids : picked?.kind === "node" ? [{ id: picked.id }] : [];
    if (!target.length) return;
    shellRef.current?.dispatchEvent(new CustomEvent("aid-fit-selection", { detail: target }));
  }, [rfNodes, picked]);

  return (
    <ChartActionsProvider
      value={{
        onTag,
        onDeleteEdge: deleteEdgeById,
        canEditEdges: interactive,
      }}
    >
      <ChartCardProvider
        value={{
          interactive,
          sizes: session.local.sizes,
          rotations: session.local.rotations,
          onSize: session.setSize,
          onRotate: session.setRotation,
        }}
      >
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
            <span className="chart-hint">Drag a card to place it. Moves autosave.</span>
            {saving ? <span className="chart-hint">Saving…</span> : null}
            {notice ? (
              <span className="chart-alert" role="alert">
                {notice}
              </span>
            ) : null}
            {!liveNodes.length ? <span className="chart-hint">Hire an engineer or load GitHub issues to fill the chart.</span> : null}
          </div>
          <div className="chart chart-shell" ref={shellRef} data-chart-id="hierarchy">
            <ReactFlowProvider>
              <FitSelectionBridge shellRef={shellRef} />
              <ChartCanvas
                rfNodes={rfNodes}
                rfEdges={rfEdges}
                onNodesChange={onNodesChange}
                onEdgesChange={onChartEdgesChange}
                onConnect={onConnect}
                onReconnect={onReconnect}
                onReconnectEnd={onReconnectEnd}
                reconnectOk={reconnectOk}
                onConnectEnd={onConnectEnd}
                isValidConnection={isValidConnection}
                onNodeDragStart={rememberHistory}
                onNodeDrag={(_event, node) => {
                  const moving = {
                    id: node.id,
                    x: node.position.x,
                    y: node.position.y,
                    w: Number(node.style?.width) || 160,
                    h: Number(node.style?.height) || 56,
                  };
                  const others = rfNodesRef.current
                    .filter((item) => item.id !== node.id)
                    .map((item) => ({
                      id: item.id,
                      x: item.position.x,
                      y: item.position.y,
                      w: Number(item.style?.width) || 160,
                      h: Number(item.style?.height) || 56,
                    }));
                  setHelperLines(helperLinesFor(moving, others));
                }}
                onNodeDragStop={() => {
                  setHelperLines(null);
                  queueSave();
                  publishPeers(Object.fromEntries(positions.current));
                }}
                onNodeClick={onNodeClick}
                onNodeDoubleClick={onNodeDoubleClick}
                onEdgeClick={onEdgeClick}
                onPaneClick={clearSelection}
                onNodeContextMenu={(event, node) => {
                  event.preventDefault();
                  session.setMenu({ x: event.clientX, y: event.clientY, kind: "node", id: node.id });
                }}
                onEdgeContextMenu={(event, edge) => {
                  event.preventDefault();
                  session.setMenu({ x: event.clientX, y: event.clientY, kind: "edge", id: edge.id });
                }}
                onPaneContextMenu={(event) => {
                  event.preventDefault();
                  session.setMenu({ x: event.clientX, y: event.clientY, kind: "pane" });
                }}
                onMoveEnd={(_event, viewport) => session.setViewport(viewport)}
                fitGeneration={fitGeneration}
                flowCommand={flowCommand}
                flowTick={flowTick}
                interactive={interactive}
                onInteractiveChange={onInteractiveChange}
                picked={picked}
                drawerOpen={drawerOpen}
                shellRef={shellRef}
                snap={session.local.snap}
                savedViewport={session.local.viewport}
                chrome={
                  <ChartChrome
                    chartId="hierarchy"
                    nodes={rfNodes}
                    edges={rfEdges}
                    interactive={interactive}
                    minimap={session.local.minimap}
                    snap={session.local.snap}
                    edgeShape={session.local.edgeShape}
                    shortcutsOpen={session.shortcutsOpen}
                    draw={session.draw}
                    erase={session.erase}
                    strokes={session.local.strokes}
                    helperLines={helperLines}
                    canEditEdges={interactive}
                    onMinimap={session.setMinimap}
                    onSnap={session.setSnap}
                    onEdgeShape={session.setEdgeShape}
                    onShortcuts={session.setShortcutsOpen}
                    onDraw={session.setDraw}
                    onErase={session.setErase}
                    onStrokes={session.setStrokes}
                    onTidy={tidy}
                    onFitSelection={() => {
                      const selectedIds = rfNodes.filter((node) => node.selected).map((node) => ({ id: node.id }));
                      const ids = selectedIds.length ? selectedIds : picked?.kind === "node" ? [{ id: picked.id }] : [];
                      const host = shellRef.current;
                      if (!host) return;
                      const flowRoot = host.querySelector(".react-flow");
                      void flowRoot;
                      fitSelection();
                      if (ids.length) {
                        const event = new CustomEvent("aid-fit-selection", { detail: ids });
                        host.dispatchEvent(event);
                      }
                    }}
                    onUndo={undo}
                    onRedo={redo}
                    onFindJump={(id) => {
                      setPicked({ kind: "node", id });
                      setDrawerOpen(true);
                    }}
                    onToggleCollapse={session.toggleCollapse}
                    collapsed={collapsed}
                    onDeleteEdge={deleteEdgeById}
                    onTag={onTag}
                    onEdit={onEdit}
                    picked={picked}
                    menu={session.menu}
                    onMenu={session.setMenu}
                  />
                }
              />
            </ReactFlowProvider>
            <PropertyDrawer
              open={Boolean(drawerOpen && ((picked?.kind === "node" && selectedNode) || (picked?.kind === "edge" && selectedEdge)))}
              onClose={() => setDrawerOpen(false)}
            >
              {picked?.kind === "node" && selectedNode ? (
                <>
                  <p className="team-agent-name">{selectedNode.data.label}</p>
                  <p>{selectedNode.data.orgType}</p>
                  {selectedNode.data.description ? <p>{selectedNode.data.description}</p> : null}
                  {selectedNode.data.engineerId ? <p>Engineer {selectedNode.data.engineerId}</p> : null}
                  {selectedNode.data.kind ? <p>Kind {selectedNode.data.kind}</p> : null}
                  {selectedNode.data.issueNumber ? <p>Issue #{selectedNode.data.issueNumber}</p> : null}
                  {selectedNode.data.workBadge ? <p>{selectedNode.data.workBadge}</p> : <p>Idle</p>}
                </>
              ) : null}
              {picked?.kind === "edge" && selectedEdge ? (
                <>
                  <p>{String(selectedEdge.label || "reports-to")}</p>
                  <p>
                    {selectedEdge.source} → {selectedEdge.target}
                  </p>
                </>
              ) : null}
            </PropertyDrawer>
          </div>
          {onAttach ? (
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
                <option value="">Insert issue as USR/REQ/FNC/CMP/UNT/TST</option>
                {issues.map((issue) => (
                  <option key={issue.number} value={issue.number}>
                    #{issue.number} {issue.kind || "USR"} {issue.title}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>
      </ChartCardProvider>
    </ChartActionsProvider>
  );
}

function FitSelectionBridge({ shellRef }: { shellRef: RefObject<HTMLDivElement | null> }) {
  const flow = useReactFlow();
  useEffect(() => {
    const host = shellRef.current;
    if (!host) return;
    const onFit = (event: Event) => {
      const ids = (event as CustomEvent<Array<{ id: string }>>).detail;
      if (ids?.length) void flow.fitView({ nodes: ids, padding: 0.3, duration: 220 });
    };
    host.addEventListener("aid-fit-selection", onFit);
    return () => host.removeEventListener("aid-fit-selection", onFit);
  }, [flow, shellRef]);
  return null;
}
