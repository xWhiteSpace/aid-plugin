import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  Background,
  ConnectionMode,
  Controls,
  MiniMap,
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
  type OnReconnect,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  applyParent,
  clearParents,
  connectionError,
  hierarchyEdge,
  inferDirection,
  mergePositions,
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
import type { Engineer, Issue, OrgNode } from "../types";
import { ChartActionsProvider, NodeTag, type FlowCommand } from "./chartActions";
import { centerSelection, type ChartFlow } from "./chartViewport";
import { PropertyDrawer } from "./PropertyDrawer";

function DeptNode({ data, selected }: { data: FlowOrgData; selected?: boolean }) {
  return (
    <div className={`org-node department${selected ? " selected" : ""}`}>
      <NodePorts />
      <NodeTag label={data.label} />
      {data.label}
    </div>
  );
}

function RoleNode({ data, selected }: { data: FlowOrgData; selected?: boolean }) {
  return (
    <div className={`org-node role${selected ? " selected" : ""}`}>
      <NodePorts />
      <NodeTag label={data.label} />
      <strong>{data.label}</strong>
      <div className="org-meta">{data.description || data.engineerId}</div>
      {data.workBadge ? (
        <span className={`work-badge work-${data.workState || "open"}`}>{data.workBadge}</span>
      ) : null}
    </div>
  );
}

function LeafNode({ data, selected }: { data: FlowOrgData; selected?: boolean }) {
  const kindClass = data.orgType === "deliverable" && data.kind ? ` kind-${data.kind}` : "";
  return (
    <div className={`org-node ${data.orgType}${kindClass}${selected ? " selected" : ""}`}>
      <NodePorts />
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

type Props = {
  nodes: OrgNode[];
  engineers?: Engineer[];
  issues: Issue[];
  selectedId?: string | null;
  onSelect: (id: string | null) => void;
  onAttach?: (issue: Issue, parentId: string) => void;
  onCommit: (nodes: OrgNode[]) => Promise<void>;
  onTag: (label: string) => void;
  saving?: boolean;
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
  picked,
  drawerOpen,
  shellRef,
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
  onEdgeClick: EdgeMouseHandler;
  onPaneClick: () => void;
  fitGeneration: number;
  flowCommand?: FlowCommand | null;
  flowTick?: number;
  interactive: boolean;
  picked: { kind: "node" | "edge"; id: string } | null;
  drawerOpen: boolean;
  shellRef: RefObject<HTMLDivElement | null>;
}) {
  const flow = useReactFlow();
  const { fitView, zoomIn, zoomOut } = flow;
  const flowRef = useRef(flow);
  flowRef.current = flow;

  useEffect(() => {
    if (!rfNodes.length) return;
    const frame = window.requestAnimationFrame(() => {
      void fitView({ padding: 0.16, minZoom: 0.35, maxZoom: 1 });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [fitGeneration, fitView, rfNodes.length]);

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
      onReconnect={onReconnect}
      onNodeDragStop={onNodeDragStop}
      onNodeClick={onNodeClick}
      onEdgeClick={onEdgeClick}
      onPaneClick={onPaneClick}
      isValidConnection={isValidConnection}
      minZoom={0.25}
      maxZoom={1.6}
      nodesDraggable={interactive}
      nodesConnectable={interactive}
      edgesReconnectable={interactive}
      edgesFocusable
      elementsSelectable={interactive}
      panOnDrag
      zoomOnScroll
      deleteKeyCode={["Backspace", "Delete"]}
      connectionRadius={32}
      proOptions={{ hideAttribution: true }}
      aria-label="Hierarchy chart"
    >
      <Background color="rgba(168, 206, 255, 0.32)" />
      <Controls />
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
  onTag,
  saving,
  flowCommand,
  flowTick,
  interactive = true,
}: Props) {
  const mergedNodes = useMemo(() => mergeSavedOrg(nodes, engineers), [nodes, engineers]);
  const liveNodes = useMemo(() => applyLiveWorkRefresh(mergedNodes, issues), [mergedNodes, issues]);
  const [direction, setDirection] = useState<RankDir>(() => inferDirection(liveNodes) ?? "TB");
  const [notice, setNotice] = useState<string | null>(null);
  const [fitGeneration, setFitGeneration] = useState(0);
  const [restoreTick, setRestoreTick] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [picked, setPicked] = useState<{ kind: "node" | "edge"; id: string } | null>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const [rfNodes, setRfNodes] = useNodesState<FlowOrgNode>([]);
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const positions = useRef(new Map<string, { x: number; y: number }>());
  const laidOutDir = useRef(direction);
  const draftRef = useRef(liveNodes);
  const savedSig = useRef("");
  const dirtyLayout = useRef(false);
  const onCommitRef = useRef(onCommit);
  const selectedRef = useRef(selectedId);
  const pickedRef = useRef(picked);
  const saveTimer = useRef<number | null>(null);
  const descriptionsRef = useRef<Record<string, string>>({});
  const issuesRef = useRef(issues);
  const nodesRef = useRef(liveNodes);
  onCommitRef.current = onCommit;
  selectedRef.current = selectedId;
  pickedRef.current = picked;
  descriptionsRef.current = Object.fromEntries(engineers.map((eng) => [eng.id, eng.description]));
  issuesRef.current = issues;
  nodesRef.current = liveNodes;

  const structureKey = useMemo(
    () => liveNodes.map((node) => `${node.id}:${node.parentId ?? ""}:${node.type}:${node.label}:${node.kind ?? ""}:${node.issueNumber ?? ""}`).join("|"),
    [liveNodes],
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

  useEffect(() => {
    const kept = keepDraggedPositions(liveNodes, positions.current);
    draftRef.current = kept;
    savedSig.current = signature(liveNodes);
    if (!positions.current.size) positions.current = positionsFromNodes(kept);
  }, [liveNodes]);

  useEffect(() => {
    const source = keepDraggedPositions(draftRef.current, positions.current);
    const keep = !dirtyLayout.current && (positions.current.size > 0 || source.some((node) => typeof node.x === "number"));
    const flow = orgToFlow(source, direction, descriptionsRef.current);
    const merged = mergePositions(flow.nodes, source, direction, positions.current, keep);
    const nextPositions = new Map<string, { x: number; y: number }>();
    for (const node of merged) nextPositions.set(node.id, node.position);
    positions.current = nextPositions;
    setRfNodes(merged.map((node) => withWorkBadge(node, source, issuesRef.current, node.id === selectedRef.current || node.data.engineerId === selectedRef.current)));
    setRfEdges(withFlowingEdges(flow.edges, pickedRef.current));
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
    setRfNodes((current) =>
      current.map((node) => {
        const pos = positions.current.get(node.id);
        return withWorkBadge(
          pos ? { ...node, position: pos } : node,
          nodesRef.current,
          issues,
          node.id === selectedRef.current || node.data.engineerId === selectedRef.current,
        );
      }),
    );
  }, [issueKey, issues, setRfNodes]);

  useEffect(() => {
    setRfNodes((current) =>
      current.map((node) => ({
        ...node,
        selected: node.id === selectedId || node.data.engineerId === selectedId,
      })),
    );
  }, [selectedId, setRfNodes]);

  useEffect(() => {
    setRfEdges((current) => withFlowingEdges(current, picked));
  }, [picked, setRfEdges]);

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
    setPicked({ kind: "node", id: node.id });
    setDrawerOpen(true);
    const engineerId = (node.data as FlowOrgData).engineerId;
    onSelect(engineerId || node.id);
  };

  const onEdgeClick: EdgeMouseHandler = (_event, edge) => {
    setPicked({ kind: "edge", id: edge.id });
    setDrawerOpen(true);
  };

  const selectedNode = rfNodes.find((node) => node.id === picked?.id);
  const selectedEdge = rfEdges.find((edge) => edge.id === picked?.id);

  function clearSelection() {
    setPicked(null);
    setDrawerOpen(false);
    onSelect(null);
  }

  useEffect(() => {
    if (!picked) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelector(".side-drawer")) return;
      setPicked(null);
      setDrawerOpen(false);
      onSelect(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picked, onSelect]);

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
          <span className="chart-hint">Drag a card to place it. Moves autosave.</span>
          {saving ? <span className="chart-hint">Saving…</span> : null}
          {notice ? (
            <span className="chart-alert" role="alert">
              {notice}
            </span>
          ) : null}
          {!liveNodes.length ? <span className="chart-hint">Hire an engineer or load GitHub issues to fill the chart.</span> : null}
        </div>
        <div className="chart chart-shell" ref={shellRef}>
          <ReactFlowProvider>
            <ChartCanvas
              rfNodes={rfNodes}
              rfEdges={rfEdges}
              onNodesChange={onNodesChange}
              onEdgesChange={onChartEdgesChange}
              onConnect={onConnect}
              onReconnect={onReconnect}
              isValidConnection={isValidConnection}
              onNodeDragStop={queueSave}
              onNodeClick={onNodeClick}
              onEdgeClick={onEdgeClick}
              onPaneClick={clearSelection}
              fitGeneration={fitGeneration}
              flowCommand={flowCommand}
              flowTick={flowTick}
              interactive={interactive}
              picked={picked}
              drawerOpen={drawerOpen}
              shellRef={shellRef}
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
    </ChartActionsProvider>
  );
}
