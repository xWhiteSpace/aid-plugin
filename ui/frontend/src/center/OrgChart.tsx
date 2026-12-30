import { useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  Position,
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
import {
  keepDraggedPositions,
  liveWorkBadge,
  positionsFromNodes,
} from "../org/chartRefresh";
import type { Engineer, Issue, OrgNode } from "../types";

function handleEnds(direction: RankDir) {
  if (direction === "TB") return { target: Position.Top, source: Position.Bottom };
  return { target: Position.Left, source: Position.Right };
}

function DeptNode({ data, selected }: { data: FlowOrgData; selected?: boolean }) {
  const ends = handleEnds(data.direction);
  return (
    <div className={`org-node department${selected ? " selected" : ""}`}>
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
      <Handle type="target" position={ends.target} />
      <strong>{data.label}</strong>
      <div className="org-meta">{data.description || data.engineerId}</div>
      {data.workBadge ? (
        <span className={`work-badge work-${data.workState || "open"}`}>{data.workBadge}</span>
      ) : null}
      <Handle type="source" position={ends.source} />
    </div>
  );
}

function DeliverableNode({ data, selected }: { data: FlowOrgData; selected?: boolean }) {
  const ends = handleEnds(data.direction);
  return (
    <div className={`org-node deliverable${data.kind ? ` kind-${data.kind}` : ""}${selected ? " selected" : ""}`}>
      <Handle type="target" position={ends.target} />
      {data.kind ? <span className="kind-pill">{data.kind}</span> : null}
      <div>
        {data.issueNumber ? `#${data.issueNumber} ` : ""}
        {data.label}
      </div>
      {data.workBadge ? (
        <span className={`work-badge work-${data.workState || "open"}`}>{data.workBadge}</span>
      ) : null}
      <Handle type="source" position={ends.source} />
    </div>
  );
}

const nodeTypes = {
  department: DeptNode,
  role: RoleNode,
  deliverable: DeliverableNode,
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
  onSelect: (id: string) => void;
  onAttach: (issue: Issue, parentId: string) => void;
  onCommit: (nodes: OrgNode[]) => Promise<void>;
  saving?: boolean;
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
  fitGeneration,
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
  fitGeneration: number;
}) {
  const { fitView } = useReactFlow();

  useEffect(() => {
    if (!rfNodes.length) return;
    const frame = window.requestAnimationFrame(() => {
      void fitView({ padding: 0.16, minZoom: 0.35, maxZoom: 1 });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [fitGeneration, fitView, rfNodes.length]);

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
      isValidConnection={isValidConnection}
      fitView
      fitViewOptions={{ padding: 0.16, minZoom: 0.35, maxZoom: 1 }}
      minZoom={0.35}
      maxZoom={2}
      nodesDraggable
      nodesConnectable
      edgesReconnectable
      edgesFocusable
      elementsSelectable
      panOnScroll
      deleteKeyCode={["Backspace", "Delete"]}
      connectionRadius={32}
      connectionLineStyle={{ stroke: "#0a5ea8", strokeWidth: 1.5 }}
      proOptions={{ hideAttribution: true }}
      aria-label="Hierarchy chart"
    >
      <Background variant={BackgroundVariant.Dots} gap={22} size={1.4} color="#b5b5b5" />
      <Controls showInteractive={false} />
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
}: Props) {
  const [direction, setDirection] = useState<RankDir>(() => inferDirection(nodes) ?? "TB");
  const [notice, setNotice] = useState<string | null>(null);
  const [fitGeneration, setFitGeneration] = useState(0);
  const [restoreTick, setRestoreTick] = useState(0);
  const [rfNodes, setRfNodes] = useNodesState<FlowOrgNode>([]);
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const positions = useRef(new Map<string, { x: number; y: number }>());
  const laidOutDir = useRef(direction);
  const draftRef = useRef(nodes);
  const savedSig = useRef("");
  const dirtyLayout = useRef(false);
  const onCommitRef = useRef(onCommit);
  const selectedRef = useRef(selectedId);
  const saveTimer = useRef<number | null>(null);
  const descriptionsRef = useRef<Record<string, string>>({});
  const issuesRef = useRef(issues);
  const nodesRef = useRef(nodes);
  onCommitRef.current = onCommit;
  selectedRef.current = selectedId;
  descriptionsRef.current = Object.fromEntries(engineers.map((eng) => [eng.id, eng.description]));
  issuesRef.current = issues;
  nodesRef.current = nodes;

  const structureKey = useMemo(
    () => nodes.map((node) => `${node.id}:${node.parentId ?? ""}:${node.type}:${node.label}:${node.kind ?? ""}:${node.issueNumber ?? ""}`).join("|"),
    [nodes],
  );
  const descriptionKey = useMemo(
    () => engineers.map((eng) => `${eng.id}:${eng.description}`).join("|"),
    [engineers],
  );
  const issueKey = useMemo(
    () => issues.map((issue) => `${issue.number}:${issue.state}:${issue.title}`).join("|"),
    [issues],
  );
  const selected = nodes.find((node) => node.id === selectedId);

  useEffect(() => {
    const kept = keepDraggedPositions(nodes, positions.current);
    draftRef.current = kept;
    savedSig.current = signature(nodes);
    if (!positions.current.size) positions.current = positionsFromNodes(kept);
  }, [nodes]);

  useEffect(() => {
    const source = keepDraggedPositions(draftRef.current, positions.current);
    const keep = !dirtyLayout.current && (positions.current.size > 0 || source.some((node) => typeof node.x === "number"));
    const flow = orgToFlow(source, direction, descriptionsRef.current);
    const merged = mergePositions(flow.nodes, source, direction, positions.current, keep);
    const nextPositions = new Map<string, { x: number; y: number }>();
    for (const node of merged) nextPositions.set(node.id, node.position);
    positions.current = nextPositions;
    setRfNodes(merged.map((node) => withWorkBadge(node, source, issuesRef.current, node.id === selectedRef.current)));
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
    setRfNodes((current) =>
      current.map((node) => {
        const pos = positions.current.get(node.id);
        return withWorkBadge(
          pos ? { ...node, position: pos } : node,
          nodesRef.current,
          issues,
          node.id === selectedRef.current,
        );
      }),
    );
  }, [issueKey, issues, setRfNodes]);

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
          style: { stroke: "#0a5ea8", strokeWidth: 1.5 },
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
            fitGeneration={fitGeneration}
          />
        </ReactFlowProvider>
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
          <option value="">Insert issue as USR/REQ/FNC/CMP/UNT/TST</option>
          {issues.map((issue) => (
            <option key={issue.number} value={issue.number}>
              #{issue.number} {issue.kind || "USR"} {issue.title}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
