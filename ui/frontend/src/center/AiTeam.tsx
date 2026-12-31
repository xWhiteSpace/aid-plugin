import { useEffect, useMemo, useRef, useState, type MouseEvent, type MutableRefObject, type ReactNode, type RefObject } from "react";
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
  type EdgeMouseHandler,
  type NodeChange,
  type NodeMouseHandler,
  type NodeTypes,
  type OnConnectEnd,
  type OnReconnect,
  type Viewport,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { icons } from "../icons";
import { applyParent, clearParents, collaboratesFlowEdges, connectionError, stampPositions } from "../org/layout";
import { keepDraggedPositions, positionsFromNodes } from "../org/chartRefresh";
import { formatStamp, portraitHue, portraitInitials } from "../org/agentCard";
import { liveWorkFromIssues, workForAgent, type LiveWork } from "../org/stages";
import { layoutTeamGraph, rosterToFlow, teamRosterOrg, type TeamAgentData, type TeamDeptData, type TeamFlowNode } from "../org/teamLayout";
import type { ChatWork, Engineer, Issue, OrgEdge, OrgNode } from "../types";
import { dutiesForAgent } from "../org/stages";
import { ChartActionsProvider, NodeTag, type FlowCommand } from "./chartActions";
import { centerSelection, type ChartFlow } from "./chartViewport";
import { floatingEdgeTypes, withFlowingEdges } from "./floatingEdge";
import { NodePorts } from "./nodePorts";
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

function workLine(work: LiveWork[]): string {
  const first = work[0];
  if (!first) return "";
  return work.length > 1 ? `#${first.issueNumber} +${work.length - 1}` : `#${first.issueNumber} ${first.title}`;
}

type AgentCardData = TeamAgentData & {
  duty: string;
  work: LiveWork[];
  working: boolean;
  job: string;
  liveTask: string;
  liveTool: string;
  livePath: string;
  lastFinished: string;
  nodeClass: "AI Agent";
  idNumber: string;
  picture: string;
  createdBy: string;
  updatedAt: string;
  skills: string[];
  tools: string[];
  model: string;
  instructionsOrg: string;
  instructionsOrgCustom: string;
  instructionsProj: string;
  instructionsTeam: string;
  instructionsExpertise: string;
};

function AgentPortrait({ data }: { data: Pick<AgentCardData, "name" | "engineerId" | "picture"> }) {
  if (data.picture) {
    return <img className="id-portrait" src={data.picture} alt="" />;
  }
  return (
    <div className="id-portrait" style={{ background: `hsl(${portraitHue(data.engineerId)} 42% 32%)` }} aria-hidden="true">
      {portraitInitials(data.name)}
    </div>
  );
}

function RootNode({ id, data, selected }: { id: string; data: { label: string }; selected?: boolean }) {
  return (
    <ChartCardShell id={id} selected={selected}>
      <div className={`team-node team-root${selected ? " selected" : ""}`}>
        <NodePorts parentLimit />
        <NodeTag label={data.label} />
        {data.label}
      </div>
    </ChartCardShell>
  );
}

function DeptNode({ id, data, selected }: { id: string; data: TeamDeptData; selected?: boolean }) {
  return (
    <ChartCardShell id={id} selected={selected}>
      <div className={`team-node team-dept${selected ? " selected" : ""}`}>
        <NodePorts parentLimit />
        <NodeTag label={data.label} />
        {data.label}
      </div>
    </ChartCardShell>
  );
}

function AgentNode({ id, data, selected }: { id: string; data: AgentCardData; selected?: boolean }) {
  return (
    <ChartCardShell id={id} selected={selected}>
      <div className={`team-node team-agent${selected ? " selected" : ""}${data.working ? " working" : ""}`} aria-selected={selected}>
        <NodePorts parentLimit />
        <div className="id-card-motion">
          <NodeTag label={data.name} />
          <div className="id-card-head">
            <AgentPortrait data={data} />
            <div className="id-card-who">
              <div className="team-agent-name">{data.name}</div>
              <div className="id-card-id">ID {data.idNumber}</div>
              <div className="id-card-class">{data.nodeClass}</div>
            </div>
          </div>
          <div className="team-agent-duty">{data.duty || data.engineerId}</div>
          <div className="team-agent-job">{data.job || "No job owned"}</div>
          <div className="team-agent-meta">
            {data.kinds.map((kind) => (
              <span key={kind} className="kind-pill">{kind}</span>
            ))}
            <span className="kind-pill">{data.source === "hired" ? "Hired" : "Plugin"}</span>
            <span className="kind-pill">{data.model}</span>
          </div>
          {data.working ? (
            <div className="team-agent-work">
              {data.liveTask || workLine(data.work) || "Working"}
              {data.liveTool ? ` · ${data.liveTool}` : ""}
              {data.livePath ? ` · ${data.livePath}` : ""}
            </div>
          ) : (
            <div className="team-agent-idle">Idle</div>
          )}
          {data.lastFinished ? <div className="team-agent-last">{data.lastFinished}</div> : null}
          {data.work.length ? <div className="team-agent-issues">{workLine(data.work)}</div> : null}
        </div>
      </div>
    </ChartCardShell>
  );
}

const nodeTypes = {
  teamRoot: RootNode,
  teamDept: DeptNode,
  teamAgent: AgentNode,
} satisfies NodeTypes;

function cardData(
  engineer: Engineer | undefined,
  fallback: TeamAgentData,
  work: LiveWork[],
  chatWork: ChatWork | null | undefined,
  lastFinished: Record<string, string> | undefined,
): AgentCardData {
  const mine = engineer ? workForAgent(engineer, work) : [];
  const memberId = engineer?.id || fallback.engineerId;
  const live = Boolean(chatWork?.running && memberId && chatWork.engineerId === memberId);
  const duties = memberId ? dutiesForAgent(memberId) : [];
  return {
    ...fallback,
    duty: engineer?.description || fallback.name || "",
    work: mine,
    working: live,
    job: duties.map((duty) => duty.label).join(" · ") || engineer?.kinds.join(" · ") || "",
    liveTask: live ? chatWork?.task || "" : "",
    liveTool: live ? chatWork?.tool || "" : "",
    livePath: live ? chatWork?.path || "" : "",
    lastFinished: (memberId && lastFinished?.[memberId]) || "",
    nodeClass: "AI Agent",
    idNumber: engineer?.idNumber || fallback.engineerId,
    picture: engineer?.picture || "",
    createdBy: engineer?.createdBy || (fallback.source === "hired" ? "person" : "A.I.D plugin"),
    updatedAt: engineer?.updatedAt || "",
    skills: engineer?.skills?.length ? engineer.skills : (engineer?.description ? [engineer.description] : []),
    tools: engineer?.tools || [],
    model: engineer?.model || "inherit-parent",
    instructionsOrg: engineer?.instructionsOrg || "",
    instructionsOrgCustom: engineer?.instructionsOrgCustom || "",
    instructionsProj: engineer?.instructionsProj || "",
    instructionsTeam: engineer?.instructionsTeam || "",
    instructionsExpertise: engineer?.instructionsExpertise || engineer?.instructions || "",
  };
}

function decorateNodes(
  nodes: TeamFlowNode[],
  engineers: Engineer[],
  issues: Issue[],
  chatWork?: ChatWork | null,
  lastFinished?: Record<string, string>,
): TeamFlowNode[] {
  const byId = new Map(engineers.map((row) => [row.id, row]));
  const work = liveWorkFromIssues(issues);
  return nodes.map((node) => {
    if (node.type !== "teamAgent") {
      return { ...node, selected: Boolean(node.selected) };
    }
    const data = node.data as TeamAgentData;
    const engineer = byId.get(data.engineerId);
    return {
      ...node,
      selected: Boolean(node.selected),
      data: cardData(engineer, data, work, chatWork, lastFinished),
    };
  });
}

type Snapshot = {
  org: OrgNode[];
  positions: Array<[string, { x: number; y: number }]>;
};

type Props = {
  engineers: Engineer[];
  issues: Issue[];
  org: OrgNode[];
  orgEdges?: OrgEdge[];
  lastFinished?: Record<string, string>;
  chatWork?: ChatWork | null;
  selectedId?: string | null;
  onSelect: (engineerId: string | null) => void;
  onHire: () => void;
  onEdit: (engineerId: string) => void;
  onDelete?: (engineerId: string) => void;
  onTag: (label: string) => void;
  onCommit: (nodes: OrgNode[], edges?: OrgEdge[]) => Promise<void>;
  saving?: boolean;
  flowCommand?: FlowCommand | null;
  flowTick?: number;
  interactive?: boolean;
  onInteractiveChange?: (next: boolean) => void;
};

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
  rfNodes: TeamFlowNode[];
  rfEdges: Edge[];
  onNodesChange: (changes: NodeChange<TeamFlowNode>[]) => void;
  onEdgesChange: (changes: EdgeChange<Edge>[]) => void;
  onConnect: (connection: Connection) => void;
  onReconnect: OnReconnect;
  onReconnectEnd: (event: globalThis.MouseEvent | TouchEvent, edge: Edge) => void;
  onConnectEnd: OnConnectEnd;
  isValidConnection: (connection: Connection | Edge) => boolean;
  onNodeDragStart: () => void;
  onNodeDrag: (_event: unknown, node: TeamFlowNode) => void;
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
      void fitView({ padding: 0.18 });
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
      aria-label="AI Team chart"
      {...SHARED_FLOW}
    >
      <Background color="rgba(168, 206, 255, 0.32)" />
      <Controls onInteractiveChange={onInteractiveChange} />
      {chrome}
    </ReactFlow>
  );
}

export function AiTeam({
  engineers,
  issues,
  org,
  orgEdges = [],
  lastFinished,
  chatWork,
  selectedId,
  onSelect,
  onHire,
  onEdit,
  onDelete,
  onTag,
  onCommit,
  saving,
  flowCommand,
  flowTick,
  interactive = true,
  onInteractiveChange,
}: Props) {
  const session = useChartSession("ai-team");
  const roster = useMemo(() => teamRosterOrg(org, engineers), [org, engineers]);
  const [notice, setNotice] = useState<string | null>(null);
  const [fitGeneration, setFitGeneration] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [picked, setPicked] = useState<{ kind: "node" | "edge"; id: string } | null>(null);
  const [helperLines, setHelperLines] = useState<HelperLines | null>(null);
  const [, setHistory] = useState<HistoryState<Snapshot>>(() => createHistory({ org, positions: [] }));
  const pickedRef = useRef(picked);
  const clipboard = useRef<CopyCard[]>([]);
  const reconnectOk = useRef(true);
  const shellRef = useRef<HTMLDivElement>(null);
  const [rfNodes, setRfNodes] = useNodesState<TeamFlowNode>([]);
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const positions = useRef(new Map<string, { x: number; y: number }>());
  const draftRef = useRef(org);
  const onCommitRef = useRef(onCommit);
  const saveTimer = useRef<number | null>(null);
  const engineersRef = useRef(engineers);
  const issuesRef = useRef(issues);
  const rfNodesRef = useRef(rfNodes);
  onCommitRef.current = onCommit;
  pickedRef.current = picked;
  engineersRef.current = engineers;
  issuesRef.current = issues;
  rfNodesRef.current = rfNodes;

  const structureKey = useMemo(
    () => [
      roster.map((node) => `${node.id}:${node.parentId ?? ""}:${node.type}:${node.label}:${node.engineerId ?? ""}`).join("|"),
      orgEdges.filter((edge) => edge.relationship === "collaborates").map((edge) => edge.id).join("|"),
    ].join("::"),
    [roster, orgEdges],
  );
  const issueKey = useMemo(
    () => issues.map((issue) => `${issue.number}:${issue.state}:${issue.title}`).join("|"),
    [issues],
  );
  const collapsed = session.local.collapsed;

  const publishPeers = useChartPeers("ai-team", session.sender, (remote) => {
    for (const [id, pos] of Object.entries(remote)) positions.current.set(id, pos);
    setRfNodes((current) => current.map((node) => (remote[node.id] && !node.parentId ? { ...node, position: remote[node.id] } : node)));
  });

  function snapshotNow(): Snapshot {
    return { org: cloneSnapshot(draftRef.current), positions: [...positions.current.entries()] };
  }

  function rememberHistory() {
    setHistory((current) => pushHistory(current, snapshotNow()));
  }

  useEffect(() => {
    const kept = keepDraggedPositions(org, positions.current);
    draftRef.current = kept;
    for (const [id, pos] of positionsFromNodes(kept)) {
      if (!positions.current.has(id)) positions.current.set(id, pos);
    }
  }, [org]);

  useEffect(() => {
    const source = keepDraggedPositions(draftRef.current, positions.current);
    const hidden = hiddenByCollapse(teamRosterOrg(source, engineersRef.current), collapsed);
    const flow = rosterToFlow(source, engineersRef.current, positions.current);
    const visibleNodes = flow.nodes.filter((node) => !hidden.has(node.id));
    const visibleIds = new Set(visibleNodes.map((node) => node.id));
    const visibleEdges = collaboratesFlowEdges(orgEdges, visibleIds);
    const grouped = applyDepartmentGroups(applyCardChrome(visibleNodes, session.local.sizes), teamRosterOrg(source, engineersRef.current));
    setRfNodes((current) => {
      const keep = new Set(current.filter((node) => node.selected).map((node) => node.id));
      if (pickedRef.current?.kind === "node" && keep.size <= 1) {
        keep.clear();
        keep.add(pickedRef.current.id);
      }
      return decorateNodes(
        grouped.map((node) => ({ ...node, selected: keep.has(node.id) })),
        engineersRef.current,
        issuesRef.current,
        chatWork,
        lastFinished,
      );
    });
    for (const [id, pos] of positionsAbsolute(grouped)) positions.current.set(id, pos);
    setRfEdges(withFlowingEdges(visibleEdges, pickedRef.current, session.local.edgeShape));
  }, [structureKey, selectedId, collapsed, session.local.sizes, session.local.edgeShape, orgEdges, chatWork, lastFinished, setRfNodes, setRfEdges]);

  useEffect(() => {
    setRfNodes((current) =>
      decorateNodes(
        current.map((node) => {
          const pos = positions.current.get(node.id);
          return pos && !node.parentId ? { ...node, position: pos } : node;
        }),
        engineers,
        issues,
        chatWork,
        lastFinished,
      ),
    );
  }, [issueKey, issues, engineers, selectedId, chatWork, lastFinished, setRfNodes]);

  useEffect(() => {
    setRfEdges((current) => withFlowingEdges(current, picked, session.local.edgeShape));
  }, [picked, session.local.edgeShape, setRfEdges]);

  useEffect(() => {
    if (!roster.length) return;
    setFitGeneration((current) => (current === 0 ? 1 : current));
  }, [roster.length]);

  async function persist(next: OrgNode[], edges?: OrgEdge[]) {
    const previous = draftRef.current;
    draftRef.current = next;
    try {
      await onCommitRef.current(next, edges);
      setNotice(null);
    } catch (err) {
      draftRef.current = previous;
      setNotice(err instanceof Error ? err.message : "Could not save team layout");
    }
  }

  function stampedOrg(): OrgNode[] {
    const stampedRoster = stampPositions(teamRosterOrg(draftRef.current, engineersRef.current), positions.current);
    const byId = new Map(stampedRoster.map((node) => [node.id, node]));
    const next = draftRef.current.map((node) => {
      const stamped = byId.get(node.id);
      return stamped ? { ...node, x: stamped.x, y: stamped.y, parentId: stamped.parentId } : node;
    });
    for (const node of stampedRoster) {
      if (!next.some((item) => item.id === node.id)) next.push(node);
    }
    return next;
  }

  function queueSave() {
    draftRef.current = stampedOrg();
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null;
      void persist(stampedOrg());
    }, 350);
  }

  function onNodesChange(changes: NodeChange<TeamFlowNode>[]) {
    setRfNodes((current) => {
      const next = applyNodeChanges(changes, current);
      for (const [id, pos] of positionsAbsolute(next)) positions.current.set(id, pos);
      return next;
    });
  }

  function teamEdge(parentId: string, childId: string): Edge {
    return {
      id: `${parentId}-${childId}`,
      source: parentId,
      target: childId,
      type: "floating",
      reconnectable: true,
      label: "reports-to",
      data: { relationship: "reports-to" },
    };
  }

  function deleteEdgeById(id: string) {
    const edge = rfEdges.find((item) => item.id === id);
    if (!edge) return;
    rememberHistory();
    setRfEdges((edges) => edges.filter((item) => item.id !== id));
    if ((edge.data as { relationship?: string } | undefined)?.relationship === "collaborates") return;
    const rosterNow = teamRosterOrg(draftRef.current, engineersRef.current);
    void persist(stampPositions(clearParents(rosterNow, [edge.target]), positions.current));
  }

  function onChartEdgesChange(changes: EdgeChange<Edge>[]) {
    const removed = new Set(changes.filter((change) => change.type === "remove").map((change) => change.id));
    const dropped = rfEdges.filter((edge) => removed.has(edge.id) && (edge.data as { relationship?: string } | undefined)?.relationship !== "collaborates").map((edge) => edge.target);
    onEdgesChange(changes);
    if (!dropped.length) return;
    rememberHistory();
    const rosterNow = teamRosterOrg(draftRef.current, engineersRef.current);
    void persist(stampPositions(clearParents(rosterNow, dropped), positions.current));
  }

  const onNodeClick: NodeMouseHandler = (event, node) => {
    if (!event.shiftKey) {
      setRfNodes((current) => current.map((item) => ({ ...item, selected: item.id === node.id })));
    }
    setPicked({ kind: "node", id: node.id });
    setDrawerOpen(true);
    session.setMenu(null);
    const engineerId = (node.data as TeamAgentData).engineerId;
    if (engineerId) {
      onSelect(engineerId);
      onEdit(engineerId);
    }
  };

  const onNodeDoubleClick: NodeMouseHandler = (_event, node) => {
    const engineerId = (node.data as TeamAgentData).engineerId;
    if (engineerId) onEdit(engineerId);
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

  const selectedEngineer = engineers.find((row) => row.id === selectedId) || null;
  const selectedNode = rfNodes.find((node) => node.id === picked?.id);
  const selectedEdge = rfEdges.find((edge) => edge.id === picked?.id);

  function clearSelection() {
    setPicked(null);
    setDrawerOpen(false);
    session.setMenu(null);
    setRfNodes((current) => current.map((node) => (node.selected ? { ...node, selected: false } : node)));
    onSelect(null);
  }

  function rosterNow() {
    return teamRosterOrg(draftRef.current, engineersRef.current);
  }

  function onConnect(connection: Connection) {
    if (!connection.source || !connection.target) return;
    if (connection.source === connection.target) return;
    rememberHistory();
    const edge: OrgEdge = {
      id: `collaborates:${connection.source}:${connection.target}`,
      source: connection.source,
      target: connection.target,
      relationship: "collaborates",
    };
    const nextEdges = [...orgEdges.filter((item) => item.id !== edge.id), edge];
    setRfEdges((edges) => addEdge({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      type: "floating",
      reconnectable: true,
      label: "collaborates",
      data: { relationship: "collaborates" },
    }, edges));
    void persist(stampedOrg(), nextEdges);
  }

  const onReconnect: OnReconnect = (oldEdge, connection) => {
    if (!connection.source || !connection.target) return;
    let base = rosterNow();
    if (oldEdge.target !== connection.target) base = clearParents(base, [oldEdge.target]);
    const reason = connectionError(base, connection.source, connection.target);
    if (reason) {
      setNotice(reason);
      return;
    }
    rememberHistory();
    setRfEdges((edges) =>
      reconnectEdge(oldEdge, connection, edges).map((edge) =>
        edge.source === connection.source && edge.target === connection.target ? { ...edge, ...teamEdge(connection.source, connection.target), id: edge.id } : edge,
      ),
    );
    void persist(stampPositions(applyParent(base, connection.source, connection.target), positions.current));
  };

  function onReconnectEnd(_event: globalThis.MouseEvent | TouchEvent, edge: Edge) {
    if (!reconnectOk.current) deleteEdgeById(edge.id);
    reconnectOk.current = true;
  }

  const onConnectEnd: OnConnectEnd = (_event, state) => {
    if (state.toNode || state.isValid) return;
    onHire();
  };

  function isValidConnection(connection: Connection | Edge) {
    return Boolean(connection.source && connection.target && connection.source !== connection.target);
  }

  function tidy() {
    rememberHistory();
    const flow = rosterToFlow(draftRef.current, engineersRef.current, new Map());
    const laid = layoutTeamGraph(flow.nodes, flow.edges);
    positions.current = new Map(laid.nodes.map((node) => [node.id, node.position]));
    setRfNodes((current) => {
      const keep = new Set(current.filter((node) => node.selected).map((node) => node.id));
      return decorateNodes(
        applyCardChrome(laid.nodes, session.local.sizes).map((node) => ({ ...node, selected: keep.has(node.id) })),
        engineers,
        issues,
        chatWork,
        lastFinished,
      );
    });
    setFitGeneration((current) => current + 1);
    queueSave();
  }

  function applySnapshot(snap: Snapshot) {
    draftRef.current = snap.org;
    positions.current = new Map(snap.positions);
    void persist(stampPositions(snap.org, positions.current));
    setFitGeneration((current) => current + 1);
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
    return rosterNow()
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
    const plan = pastePlan(clipboard.current, rosterNow().map((node) => node.id));
    if (plan.notices.length) setNotice(plan.notices.join(" "));
    if (plan.hireNeeded) onHire();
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
    void persist([...draftRef.current, ...added]);
  }

  function deleteSelectedCards() {
    const cards = selectedCards();
    if (!cards.length) return;
    rememberHistory();
    let next = rosterNow();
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
  }

  useChartKeys({
    enabled: () => Boolean(shellRef.current && shellRef.current.getBoundingClientRect().width > 0),
    onFind: () => window.dispatchEvent(new CustomEvent("aid-chart-find", { detail: "ai-team" })),
    onSelectAll: () => setRfNodes((current) => current.map((node) => ({ ...node, selected: true }))),
    onUndo: undo,
    onRedo: redo,
    onCopy: copySelected,
    onPaste: pasteCopied,
    onDuplicate: () => {
      copySelected();
      pasteCopied();
    },
    onFitSelection: () => {
      const selectedIds = rfNodes.filter((node) => node.selected).map((node) => ({ id: node.id }));
      const ids = selectedIds.length ? selectedIds : picked?.kind === "node" ? [{ id: picked.id }] : [];
      if (ids.length) shellRef.current?.dispatchEvent(new CustomEvent("aid-fit-selection", { detail: ids }));
    },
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

  if (!engineers.length) {
    return (
      <div className="pane-body">
        <p className="pane-empty">No engineers. Hire one to extend the plugin team.</p>
        <button type="button" className="primary" onClick={onHire}>
          Hire Engineer
        </button>
      </div>
    );
  }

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
        <div className="pane-body team-pane">
          <button type="button" className="hire-fab" onClick={onHire} aria-label="Hire Engineer" title="Hire Engineer">
            {icons.hire}
            <span>Hire Engineer</span>
          </button>
          <div className="chart-panel">
            <span className="chart-hint">Drag a card to place it. Moves autosave.</span>
            {saving ? <span className="chart-hint">Saving…</span> : null}
            {notice ? (
              <span className="chart-alert" role="alert">
                {notice}
              </span>
            ) : null}
          </div>
          <div className="chart chart-shell" ref={shellRef} data-chart-id="ai-team">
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
                onConnectEnd={onConnectEnd}
                isValidConnection={isValidConnection}
                onNodeDragStart={rememberHistory}
                onNodeDrag={(_event, node) => {
                  const moving = {
                    id: node.id,
                    x: node.position.x,
                    y: node.position.y,
                    w: Number(node.style?.width) || 200,
                    h: Number(node.style?.height) || 56,
                  };
                  const others = rfNodesRef.current
                    .filter((item) => item.id !== node.id)
                    .map((item) => ({
                      id: item.id,
                      x: item.position.x,
                      y: item.position.y,
                      w: Number(item.style?.width) || 200,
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
                reconnectOk={reconnectOk}
                chrome={
                  <ChartChrome
                    chartId="ai-team"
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
                      if (ids.length) shellRef.current?.dispatchEvent(new CustomEvent("aid-fit-selection", { detail: ids }));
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
                    onEdit={(id) => {
                      const node = rfNodes.find((item) => item.id === id);
                      const engineerId = (node?.data as TeamAgentData | undefined)?.engineerId;
                      if (engineerId) onEdit(engineerId);
                    }}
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
              {picked?.kind === "edge" && selectedEdge ? (
                <p>
                  {String(selectedEdge.label || "reports-to")}: {selectedEdge.source} → {selectedEdge.target}
                </p>
              ) : selectedNode?.type === "teamAgent" ? (
                <div className="id-card-full">
                  <div className="id-card-head">
                    <AgentPortrait data={selectedNode.data as AgentCardData} />
                    <div className="id-card-who">
                      <p className="team-agent-name">{(selectedNode.data as AgentCardData).name}</p>
                      <p className="id-card-id">ID {(selectedNode.data as AgentCardData).idNumber}</p>
                      <p className="id-card-class">{(selectedNode.data as AgentCardData).nodeClass}</p>
                    </div>
                  </div>
                  <p>Created by {(selectedNode.data as AgentCardData).createdBy}</p>
                  <p>Last updated {formatStamp((selectedNode.data as AgentCardData).updatedAt)}</p>
                  <p>{(selectedNode.data as AgentCardData).duty || "No description"}</p>
                  <p>Kind {(selectedNode.data as AgentCardData).kinds.join(" · ") || "No V-model kinds"}</p>
                  <p>Source {(selectedNode.data as AgentCardData).source === "hired" ? "Hired" : "Plugin"}</p>
                  <p>Model {(selectedNode.data as AgentCardData).model}</p>
                  <p>Skills {(selectedNode.data as AgentCardData).skills.join(" · ") || "No skills"}</p>
                  <p>Tools {(selectedNode.data as AgentCardData).tools.join(" · ") || "No confirmed tools"}</p>
                  <button type="button" className="secondary" onClick={() => onEdit((selectedNode.data as AgentCardData).engineerId)}>
                    Edit engineer
                  </button>
                </div>
              ) : (
                <p>{(selectedNode?.data as { label?: string } | undefined)?.label || selectedEngineer?.name || "A.I.D"}</p>
              )}
            </PropertyDrawer>
          </div>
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
