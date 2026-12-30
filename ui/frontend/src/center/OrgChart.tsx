import { useEffect, useMemo, useRef, useState, type MouseEvent, type MutableRefObject } from "react";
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
import { formatStamp, portraitHue, portraitInitials } from "../org/agentCard";
import {
  keepDraggedPositions,
  liveWorkBadge,
  positionsFromNodes,
} from "../org/chartRefresh";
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
import { liveWorkFromIssues, stagesForAgent, workForAgent } from "../org/stages";
import type { Engineer, Issue, OrgEdge, OrgNode } from "../types";
import { ChartActionsProvider, NodeTag, type FlowCommand } from "./chartActions";
import { centerSelection, type ChartFlow } from "./chartViewport";

function handleEnds(direction: RankDir) {
  if (direction === "TB") return { target: Position.Top, source: Position.Bottom };
  return { target: Position.Left, source: Position.Right };
}

function workLine(work: Array<{ issueNumber: number; title: string }>): string {
  const first = work[0];
  if (!first) return "";
  return work.length > 1 ? `#${first.issueNumber} +${work.length - 1}` : `#${first.issueNumber} ${first.title}`;
}

function AgentPortrait({ data }: { data: Pick<FlowOrgData, "name" | "engineerId" | "picture" | "label"> }) {
  if (data.picture) {
    return <img className="id-portrait" src={data.picture} alt="" />;
  }
  const name = data.name || data.label;
  return (
    <div className="id-portrait" style={{ background: `hsl(${portraitHue(data.engineerId || name)} 42% 32%)` }} aria-hidden="true">
      {portraitInitials(name)}
    </div>
  );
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
  const work = data.work || [];
  return (
    <div className={`team-node team-agent${selected ? " selected" : ""}${data.working ? " working" : ""}`} aria-selected={selected}>
      <div className="id-card-motion">
        <NodeTag label={data.name || data.label} />
        <Handle type="target" position={ends.target} />
        <div className="id-card-head">
          <AgentPortrait data={data} />
          <div className="id-card-who">
            <div className="team-agent-name">{data.name || data.label}</div>
            <div className="id-card-id">ID {data.idNumber || data.engineerId || data.label}</div>
            <div className="id-card-class">{data.nodeClass || "AI Agent"}</div>
          </div>
        </div>
        <div className="team-agent-duty">{data.duty || data.description || data.engineerId}</div>
        <div className="team-agent-meta">
          {(data.kinds || []).map((kind) => (
            <span key={kind} className="kind-pill">{kind}</span>
          ))}
          <span className="kind-pill">{data.source === "hired" ? "Hired" : "Plugin"}</span>
          {data.model ? <span className="kind-pill">{data.model}</span> : null}
        </div>
        {data.workBadge ? (
          <span className={`work-badge work-${data.workState || "open"}`}>{data.workBadge}</span>
        ) : data.working ? (
          <div className="team-agent-work">{workLine(work)}</div>
        ) : (
          <div className="team-agent-idle">Idle</div>
        )}
        <Handle type="source" position={ends.source} />
      </div>
    </div>
  );
}

function StageNode({ data, selected }: { data: FlowOrgData; selected?: boolean }) {
  const ends = handleEnds(data.direction);
  return (
    <div className={`team-node team-stage${selected ? " selected" : ""}${data.working ? " working" : ""}`}>
      <NodeTag label={data.label} />
      <Handle type="target" position={ends.target} />
      <span className="id-card-class">Stage</span>
      <strong>{data.label}</strong>
      {data.engineerId ? <div className="team-agent-duty">{data.engineerId}</div> : null}
      {data.workBadge ? (
        <span className={`work-badge work-${data.workState || "open"}`}>{data.workBadge}</span>
      ) : null}
      <Handle type="source" position={ends.source} />
    </div>
  );
}

function ArtifactNode({ data, selected }: { data: FlowOrgData; selected?: boolean }) {
  const ends = handleEnds(data.direction);
  return (
    <div className={`team-node team-duty${selected ? " selected" : ""}${data.working ? " working" : ""}`}>
      <NodeTag label={data.label} />
      <Handle type="target" position={ends.target} />
      <span className="id-card-class">{data.orgType === "deliverable" ? "Deliverable" : "Artifact"}</span>
      {data.kind ? <span className="kind-pill">{data.kind}</span> : null}
      <strong>
        {data.issueNumber ? `#${data.issueNumber} ` : ""}
        {data.label}
      </strong>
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
  stage: StageNode,
  artifact: ArtifactNode,
  deliverable: ArtifactNode,
} satisfies NodeTypes;

function decorateNode(
  node: FlowOrgNode,
  orgNodes: OrgNode[],
  engineers: Engineer[],
  issues: Issue[],
  selected: boolean,
): FlowOrgNode {
  const org = orgNodes.find((item) => item.id === node.id);
  const badge = org ? liveWorkBadge(org, orgNodes, issues) : null;
  const engineer = org?.engineerId ? engineers.find((item) => item.id === org.engineerId) : undefined;
  const live = engineer ? workForAgent(engineer, liveWorkFromIssues(issues)) : [];
  return {
    ...node,
    selected,
    data: {
      ...node.data,
      workBadge: badge?.label,
      workState: badge?.state,
      name: engineer?.name || node.data.label,
      duty: engineer?.description,
      picture: engineer?.picture,
      idNumber: engineer?.idNumber || engineer?.id,
      nodeClass: engineer?.nodeClass || "AI Agent",
      source: engineer?.source,
      model: engineer?.model,
      kinds: engineer?.kinds || node.data.kinds,
      working: live.length > 0,
      work: live,
      createdBy: engineer?.createdBy,
      updatedAt: engineer?.updatedAt,
      skills: engineer?.skills,
      tools: engineer?.tools,
      instructionsOrg: engineer?.instructionsOrg,
      instructionsOrgCustom: engineer?.instructionsOrgCustom,
      instructionsProj: engineer?.instructionsProj,
      instructionsTeam: engineer?.instructionsTeam,
      instructionsExpertise: engineer?.instructionsExpertise || engineer?.instructions,
      stages: engineer ? stagesForAgent(engineer.id) : undefined,
    },
  };
}

type Props = {
  nodes: OrgNode[];
  edges?: OrgEdge[];
  engineers?: Engineer[];
  issues: Issue[];
  selectedId?: string | null;
  selectedEngineer?: string | null;
  onSelect: (id: string) => void;
  onSelectEngineer?: (id: string | null) => void;
  onEdit?: (engineerId: string) => void;
  onTag: (label: string) => void;
  onAttach: (issue: Issue, parentId: string) => void;
  onCommit: (nodes: OrgNode[]) => Promise<void>;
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
  onEdgeClick: (event: MouseEvent, edge: Edge) => void;
  onPaneClick: () => void;
  fitGeneration: number;
  flowCommand?: FlowCommand | null;
  flowTick?: number;
  interactive: boolean;
}) {
  const { fitView, zoomIn, zoomOut } = useReactFlow();

  useEffect(() => {
    if (!rfNodes.length || fitGeneration === 0) return;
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
      nodesDraggable={interactive}
      nodesConnectable={interactive}
      edgesReconnectable={interactive}
      edgesFocusable
      elementsSelectable={interactive}
      panOnDrag
      zoomOnScroll
      deleteKeyCode={interactive ? ["Backspace", "Delete"] : null}
      connectionRadius={32}
      connectionLineStyle={{ stroke: "rgba(168, 206, 255, 0.62)", strokeWidth: 1.5 }}
      proOptions={{ hideAttribution: true }}
      aria-label="Hierarchy chart"
    >
      <Background variant={BackgroundVariant.Dots} gap={22} size={1.4} color="rgba(168, 206, 255, 0.32)" />
      <Controls />
      <MiniMap pannable zoomable position="bottom-right" bgColor="#0c2240" maskColor="rgba(6, 16, 32, 0.55)" nodeColor="#9ec4ff" />
    </ReactFlow>
  );
}

export function OrgChart({
  nodes,
  edges = [],
  engineers = [],
  issues,
  selectedId,
  selectedEngineer,
  onSelect,
  onSelectEngineer,
  onEdit,
  onTag,
  onAttach,
  onCommit,
  saving,
  flowCommand,
  flowTick,
  interactive = true,
}: Props) {
  const [direction, setDirection] = useState<RankDir>(() => inferDirection(nodes) ?? "TB");
  const [notice, setNotice] = useState<string | null>(null);
  const [fitGeneration, setFitGeneration] = useState(0);
  const [restoreTick, setRestoreTick] = useState(0);
  const [picked, setPicked] = useState<{ kind: "node" | "edge"; id: string } | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [rfNodes, setRfNodes] = useNodesState<FlowOrgNode>([]);
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const positions = useRef(new Map<string, { x: number; y: number }>());
  const laidOutDir = useRef(direction);
  const draftRef = useRef(nodes);
  const savedSig = useRef("");
  const dirtyLayout = useRef(false);
  const onCommitRef = useRef(onCommit);
  const selectedRef = useRef(selectedId);
  const selectedEngineerRef = useRef(selectedEngineer);
  const saveTimer = useRef<number | null>(null);
  const descriptionsRef = useRef<Record<string, string>>({});
  const issuesRef = useRef(issues);
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  const engineersRef = useRef(engineers);
  const shellRef = useRef<HTMLDivElement>(null);
  const flowRef = useRef<ChartFlow | null>(null);
  const fittedOnce = useRef(false);
  onCommitRef.current = onCommit;
  selectedRef.current = selectedId;
  selectedEngineerRef.current = selectedEngineer;
  descriptionsRef.current = Object.fromEntries(engineers.map((eng) => [eng.id, eng.description]));
  issuesRef.current = issues;
  nodesRef.current = nodes;
  edgesRef.current = edges;
  engineersRef.current = engineers;

  const structureKey = useMemo(
    () =>
      [
        nodes.map((node) => `${node.id}:${node.parentId ?? ""}:${node.type}:${node.label}:${node.kind ?? ""}:${node.issueNumber ?? ""}`).join("|"),
        edges.map((edge) => `${edge.id}:${edge.source}:${edge.target}:${edge.relationship}`).join("|"),
      ].join("::"),
    [nodes, edges],
  );
  const descriptionKey = useMemo(
    () => engineers.map((eng) => `${eng.id}:${eng.description}`).join("|"),
    [engineers],
  );
  const issueKey = useMemo(
    () => issues.map((issue) => `${issue.number}:${issue.state}:${issue.title}`).join("|"),
    [issues],
  );
  const selected = nodes.find((node) => node.id === selectedId) || nodes.find((node) => node.engineerId && node.engineerId === selectedEngineer);

  useEffect(() => {
    const kept = keepDraggedPositions(nodes, positions.current);
    draftRef.current = kept;
    savedSig.current = signature(nodes);
    if (!positions.current.size) positions.current = positionsFromNodes(kept);
  }, [nodes]);

  useEffect(() => {
    const source = keepDraggedPositions(draftRef.current, positions.current);
    const keep = !dirtyLayout.current && (positions.current.size > 0 || source.some((node) => typeof node.x === "number"));
    const flow = orgToFlow(source, direction, descriptionsRef.current, edgesRef.current);
    const merged = mergePositions(flow.nodes, source, direction, positions.current, keep);
    const nextPositions = new Map<string, { x: number; y: number }>();
    for (const node of merged) nextPositions.set(node.id, node.position);
    positions.current = nextPositions;
    setRfNodes(
      merged.map((node) =>
        decorateNode(
          node,
          source,
          engineersRef.current,
          issuesRef.current,
          node.id === selectedRef.current || node.data.engineerId === selectedEngineerRef.current,
        ),
      ),
    );
    setRfEdges(flow.edges);
    if (laidOutDir.current !== direction) {
      laidOutDir.current = direction;
      setFitGeneration((current) => current + 1);
    }
    if (!fittedOnce.current && merged.length) {
      fittedOnce.current = true;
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
        return decorateNode(
          pos ? { ...node, position: pos } : node,
          nodesRef.current,
          engineersRef.current,
          issues,
          node.id === selectedRef.current || node.data.engineerId === selectedEngineer,
        );
      }),
    );
  }, [issueKey, issues, selectedEngineer, setRfNodes]);

  useEffect(() => {
    setRfNodes((current) =>
      current.map((node) => ({
        ...node,
        selected: node.id === selectedId || node.data.engineerId === selectedEngineer,
      })),
    );
  }, [selectedId, selectedEngineer, setRfNodes]);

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
    onSelect(node.id);
    const engineerId = (node.data as FlowOrgData).engineerId;
    if (engineerId) onSelectEngineer?.(engineerId);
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
    setRfEdges((current) => {
      const withoutOld = current.filter((edge) => edge.target !== connection.target);
      return addEdge(
        {
          ...connection,
          id: `${connection.source}-${connection.target}`,
          type: "smoothstep",
          reconnectable: true,
          style: { stroke: "rgba(168, 206, 255, 0.62)", strokeWidth: 1.5 },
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
    setRfEdges((current) => reconnectEdge(oldEdge, connection, current));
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

  const selectedNode = rfNodes.find((node) => node.id === picked?.id);
  const selectedEdge = rfEdges.find((edge) => edge.id === picked?.id);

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
        <div className="chart chart-shell" ref={shellRef}>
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
              fitGeneration={fitGeneration}
              flowCommand={flowCommand}
              flowTick={flowTick}
              interactive={interactive}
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
              {selectedNode.type === "role" ? (
                <RoleDrawer data={selectedNode.data} onEdit={onEdit} />
              ) : (
                <SimpleDrawer data={selectedNode.data} />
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
    </ChartActionsProvider>
  );
}

function FlowBridge({ flowRef }: { flowRef: MutableRefObject<ChartFlow | null> }) {
  const flow = useReactFlow();
  flowRef.current = flow as unknown as ChartFlow;
  return null;
}

function ContractBlock({ label, text }: { label: string; text: string }) {
  return (
    <section className="id-contract">
      <h3>{label}</h3>
      <p>{text.trim() || `No ${label.toLowerCase()} rules`}</p>
    </section>
  );
}

function RoleDrawer({ data, onEdit }: { data: FlowOrgData; onEdit?: (engineerId: string) => void }) {
  const work = data.work || [];
  return (
    <div className="id-card-full">
      <div className="id-card-head">
        <AgentPortrait data={data} />
        <div className="id-card-who">
          <p className="team-agent-name">{data.name || data.label}</p>
          <p className="id-card-id">ID {data.idNumber || data.engineerId || data.label}</p>
          <p className="id-card-class">{data.nodeClass || "AI Agent"}</p>
        </div>
      </div>
      <p>Created by {data.createdBy || "A.I.D plugin"}</p>
      <p>Last updated {formatStamp(data.updatedAt)}</p>
      <p>{data.duty || data.description || "No description"}</p>
      <p>Kind {(data.kinds || []).join(" · ") || "No V-model kinds"}</p>
      <p>Source {data.source === "hired" ? "Hired" : "Plugin"}</p>
      <p>Model {data.model || "inherit-parent"}</p>
      <p>Skills {(data.skills || []).join(" · ") || "No skills"}</p>
      <p>Tools {(data.tools || []).join(" · ") || "No confirmed tools"}</p>
      <p>{data.stages?.length ? data.stages.join(" · ") : "Support"}</p>
      {work.length ? (
        <ul className="chart-work-list">
          {work.map((row) => (
            <li key={row.issueNumber}>#{row.issueNumber} {row.title}</li>
          ))}
        </ul>
      ) : (
        <p>Idle</p>
      )}
      <ContractBlock label="Org" text={data.instructionsOrg || ""} />
      <ContractBlock label="Org custom" text={data.instructionsOrgCustom || ""} />
      <ContractBlock label="Project" text={data.instructionsProj || ""} />
      <ContractBlock label="Team" text={data.instructionsTeam || ""} />
      <section className="id-contract">
        <h3>Known expertise</h3>
        <p>{(data.instructionsExpertise || "").trim() || "No known expertise"}</p>
      </section>
      {data.engineerId && onEdit ? (
        <button type="button" className="secondary" onClick={() => onEdit(data.engineerId as string)}>
          Edit engineer
        </button>
      ) : null}
    </div>
  );
}

function SimpleDrawer({ data }: { data: FlowOrgData }) {
  return (
    <>
      <p className="team-agent-name">{data.label}</p>
      <p>{data.orgType}</p>
      {data.kind ? <p>Kind {data.kind}</p> : null}
      {data.issueNumber ? <p>Issue #{data.issueNumber}</p> : null}
      {data.engineerId ? <p>{data.engineerId}</p> : null}
      {data.workBadge ? <p>{data.workBadge}</p> : null}
    </>
  );
}
