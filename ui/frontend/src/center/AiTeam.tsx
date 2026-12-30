import { useEffect, useMemo, useRef, useState, type MouseEvent, type MutableRefObject } from "react";
import {
  Background,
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
  type NodeMouseHandler,
  type NodeTypes,
  type OnReconnect,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { icons } from "../icons";
import {
  applyParent,
  clearParents,
  connectionError,
} from "../org/layout";
import {
  keepDraggedPositions,
  positionsFromNodes,
} from "../org/chartRefresh";
import {
  mergeTeamOrg,
  orgSignature,
  rosterChanged,
  stampRosterPositions,
  teamRosterToFlow,
  type RosterAgentData,
  type RosterFlowNode,
} from "../org/teamLayout";
import type { Engineer, Issue, OrgNode } from "../types";
import { ChartActionsProvider, type FlowCommand } from "./chartActions";
import { centerSelection, type ChartFlow } from "./chartViewport";
import { TeamAgentDrawer, TeamAgentNode, TeamDeptNode, TeamRootNode } from "./teamCards";

const nodeTypes = {
  teamRoot: TeamRootNode,
  teamDept: TeamDeptNode,
  teamAgent: TeamAgentNode,
} satisfies NodeTypes;

type Props = {
  engineers: Engineer[];
  org: OrgNode[];
  issues: Issue[];
  owner: string;
  repo: string;
  selectedId?: string | null;
  onSelect: (engineerId: string) => void;
  onHire: () => void;
  onEdit: (engineerId: string) => void;
  onTag: (label: string) => void;
  onCommit: (nodes: OrgNode[]) => Promise<void>;
  saving?: boolean;
  flowCommand?: FlowCommand | null;
  flowTick?: number;
  interactive?: boolean;
};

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
  flowCommand,
  flowTick,
  interactive,
  fitOnce,
}: {
  rfNodes: RosterFlowNode[];
  rfEdges: Edge[];
  onNodesChange: (changes: NodeChange<RosterFlowNode>[]) => void;
  onEdgesChange: (changes: EdgeChange<Edge>[]) => void;
  onConnect: (connection: Connection) => void;
  onReconnect: OnReconnect;
  isValidConnection: (connection: Connection | Edge) => boolean;
  onNodeDragStop: () => void;
  onNodeClick: NodeMouseHandler;
  onEdgeClick: (event: MouseEvent, edge: Edge) => void;
  onPaneClick: () => void;
  flowCommand?: FlowCommand | null;
  flowTick?: number;
  interactive: boolean;
  fitOnce: number;
}) {
  const { zoomIn, zoomOut, fitView } = useReactFlow();

  useEffect(() => {
    if (!rfNodes.length || !fitOnce) return;
    const frame = window.requestAnimationFrame(() => {
      void fitView({ padding: 0.18 });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [fitOnce, fitView, rfNodes.length]);

  useEffect(() => {
    if (!flowTick || !flowCommand) return;
    if (flowCommand === "zoomIn") void zoomIn();
    if (flowCommand === "zoomOut") void zoomOut();
    if (flowCommand === "fitView") void fitView({ padding: 0.2 });
  }, [flowTick, flowCommand, zoomIn, zoomOut, fitView]);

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
      onEdgeClick={onEdgeClick}
      onPaneClick={onPaneClick}
      isValidConnection={isValidConnection}
      minZoom={0.25}
      maxZoom={1.6}
      proOptions={{ hideAttribution: true }}
      nodesDraggable={interactive}
      nodesConnectable={interactive}
      edgesReconnectable={interactive}
      edgesFocusable
      elementsSelectable={interactive}
      panOnDrag
      zoomOnScroll
      deleteKeyCode={interactive ? ["Backspace", "Delete"] : null}
      connectionRadius={32}
      aria-label="AI Team chart"
    >
      <Background color="rgba(168, 206, 255, 0.32)" />
      <Controls />
      <MiniMap pannable zoomable position="bottom-right" bgColor="#0c2240" maskColor="rgba(6, 16, 32, 0.55)" nodeColor="#9ec4ff" />
    </ReactFlow>
  );
}

export function AiTeam({
  engineers,
  org,
  issues,
  selectedId,
  onSelect,
  onHire,
  onEdit,
  onTag,
  onCommit,
  saving,
  flowCommand,
  flowTick,
  interactive = true,
}: Props) {
  const [notice, setNotice] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ kind: "node" | "edge"; id: string } | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [fitOnce, setFitOnce] = useState(0);
  const [restoreTick, setRestoreTick] = useState(0);
  const [rfNodes, setRfNodes] = useNodesState<RosterFlowNode>([]);
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const positions = useRef(new Map<string, { x: number; y: number }>());
  const draftRef = useRef(org);
  const savedSig = useRef("");
  const onCommitRef = useRef(onCommit);
  const selectedRef = useRef(selectedId);
  const saveTimer = useRef<number | null>(null);
  const mergeSig = useRef("");
  const issuesRef = useRef(issues);
  const engineersRef = useRef(engineers);
  const shellRef = useRef<HTMLDivElement>(null);
  const flowRef = useRef<ChartFlow | null>(null);
  onCommitRef.current = onCommit;
  selectedRef.current = selectedId;
  issuesRef.current = issues;
  engineersRef.current = engineers;

  const merged = useMemo(() => mergeTeamOrg(org, engineers), [org, engineers]);
  const structureKey = useMemo(
    () =>
      [
        merged.map((node) => `${node.id}:${node.parentId ?? ""}:${node.type}:${node.label}:${node.engineerId ?? ""}`).join("|"),
        engineers.map((eng) => `${eng.id}:${eng.name}:${eng.description}:${eng.model ?? ""}:${(eng.kinds || []).join(",")}`).join("|"),
      ].join("::"),
    [merged, engineers],
  );
  const issueKey = useMemo(
    () => issues.map((issue) => `${issue.number}:${issue.state}:${issue.title}:${issue.kind ?? ""}`).join("|"),
    [issues],
  );

  useEffect(() => {
    const kept = keepDraggedPositions(merged, positions.current);
    draftRef.current = kept;
    savedSig.current = orgSignature(org);
    if (!positions.current.size) positions.current = positionsFromNodes(kept);
  }, [merged, org]);

  useEffect(() => {
    const source = keepDraggedPositions(draftRef.current, positions.current);
    const flow = teamRosterToFlow(source, engineersRef.current, issuesRef.current, positions.current);
    const nextPositions = new Map<string, { x: number; y: number }>();
    for (const node of flow.nodes) nextPositions.set(node.id, node.position);
    positions.current = nextPositions;
    setRfNodes(
      flow.nodes.map((node) => ({
        ...node,
        selected:
          node.id === selectedRef.current ||
          (node.data as RosterAgentData).engineerId === selectedRef.current,
      })),
    );
    setRfEdges(flow.edges);
    if (!org.length && !engineers.length) return;
    setFitOnce((current) => (current === 0 ? 1 : current));
    if (!rosterChanged(org, flow.org)) return;
    const next = stampRosterPositions(flow.org, nextPositions);
    const sig = orgSignature(next);
    if (mergeSig.current === sig) return;
    mergeSig.current = sig;
    void persist(next);
  }, [structureKey, restoreTick, org, engineers.length, setRfEdges, setRfNodes]);

  useEffect(() => {
    const source = keepDraggedPositions(draftRef.current, positions.current);
    const flow = teamRosterToFlow(source, engineersRef.current, issues, positions.current);
    setRfNodes((current) =>
      current.map((node) => {
        const next = flow.nodes.find((item) => item.id === node.id);
        const pos = positions.current.get(node.id);
        return {
          ...(next ?? node),
          position: pos ?? node.position,
          selected: node.selected,
        };
      }),
    );
    setRfEdges(flow.edges);
  }, [issueKey, issues, setRfEdges, setRfNodes]);

  useEffect(() => {
    setRfNodes((current) =>
      current.map((node) => ({
        ...node,
        selected:
          node.id === picked?.id ||
          (node.data as RosterAgentData).engineerId === selectedId,
      })),
    );
  }, [picked?.id, selectedId, setRfNodes]);

  useEffect(() => {
    if (!picked || !drawerOpen) return;
    let inner = 0;
    const outer = window.requestAnimationFrame(() => {
      inner = window.requestAnimationFrame(() => {
        if (flowRef.current) centerSelection(flowRef.current, shellRef.current, picked);
      });
    });
    return () => {
      window.cancelAnimationFrame(outer);
      window.cancelAnimationFrame(inner);
    };
  }, [picked, drawerOpen]);

  async function persist(next: OrgNode[]) {
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    if (orgSignature(next) === savedSig.current) return;
    const previous = draftRef.current;
    draftRef.current = next;
    try {
      await onCommitRef.current(next);
      savedSig.current = orgSignature(next);
      setNotice(null);
    } catch (err) {
      draftRef.current = previous;
      setNotice(err instanceof Error ? err.message : "Could not save AI Team");
      setRestoreTick((tick) => tick + 1);
    }
  }

  function queueSave() {
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null;
      void persist(stampRosterPositions(draftRef.current, positions.current));
    }, 350);
  }

  function onNodesChange(changes: NodeChange<RosterFlowNode>[]) {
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
    void persist(stampRosterPositions(clearParents(draftRef.current, dropped), positions.current));
  }

  const onNodeClick: NodeMouseHandler = (_event, node) => {
    setPicked({ kind: "node", id: node.id });
    setDrawerOpen(true);
    const engineerId = (node.data as RosterAgentData).engineerId;
    if (engineerId) onSelect(engineerId);
  };

  function rememberConnection(parentId: string, childId: string) {
    const reason = connectionError(draftRef.current, parentId, childId);
    if (reason) {
      setNotice(reason);
      return;
    }
    const next = stampRosterPositions(applyParent(draftRef.current, parentId, childId), positions.current);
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
    const next = stampRosterPositions(applyParent(base, connection.source, connection.target), positions.current);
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

  const selectedNode = rfNodes.find((node) => node.id === picked?.id);
  const selectedEdge = rfEdges.find((edge) => edge.id === picked?.id);

  return (
    <ChartActionsProvider value={{ onTag }}>
      <div className="pane-body team-pane">
        <button type="button" className="hire-fab" onClick={onHire} aria-label="Hire Engineer" title="Hire Engineer">
          {icons.hire}
          <span>Hire Engineer</span>
        </button>
        {saving ? <span className="chart-hint">Saving…</span> : null}
        {notice ? (
          <span className="chart-alert" role="alert">
            {notice}
          </span>
        ) : null}
        {!engineers.length ? (
          <p className="pane-empty">No engineers. Hire one to extend the plugin team.</p>
        ) : (
          <div className="chart-shell" ref={shellRef}>
            <ReactFlowProvider>
              <FlowBridge flowRef={flowRef} />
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
                onEdgeClick={(_event, edge) => {
                  setPicked({ kind: "edge", id: edge.id });
                  setDrawerOpen(true);
                }}
                onPaneClick={() => {
                  setPicked(null);
                  setDrawerOpen(false);
                }}
                flowCommand={flowCommand}
                flowTick={flowTick}
                interactive={interactive}
                fitOnce={fitOnce}
              />
            </ReactFlowProvider>
            {picked && drawerOpen && selectedNode ? (
              <aside className="prop-drawer" aria-label="Properties">
                <div className="prop-drawer-head">
                  <h2>Properties</h2>
                  <button type="button" className="icon-btn" aria-label="Hide properties" onClick={() => setDrawerOpen(false)}>
                    {icons.hide}
                  </button>
                </div>
                {selectedNode.type === "teamAgent" ? (
                  <TeamAgentDrawer data={selectedNode.data as RosterAgentData} onEdit={onEdit} />
                ) : (
                  <p>{(selectedNode.data as { label?: string }).label || selectedNode.id}</p>
                )}
              </aside>
            ) : null}
            {picked?.kind === "edge" && drawerOpen && selectedEdge ? (
              <aside className="prop-drawer" aria-label="Properties">
                <div className="prop-drawer-head">
                  <h2>Properties</h2>
                  <button type="button" className="icon-btn" aria-label="Hide properties" onClick={() => setDrawerOpen(false)}>
                    {icons.hide}
                  </button>
                </div>
                <p>
                  {selectedEdge.source} → {selectedEdge.target}
                </p>
              </aside>
            ) : null}
          </div>
        )}
      </div>
    </ChartActionsProvider>
  );
}

function FlowBridge({ flowRef }: { flowRef: MutableRefObject<ChartFlow | null> }) {
  const flow = useReactFlow();
  flowRef.current = flow as unknown as ChartFlow;
  return null;
}
