import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  Background,
  ConnectionMode,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  applyNodeChanges,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Edge,
  type EdgeMouseHandler,
  type NodeChange,
  type NodeMouseHandler,
  type NodeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { icons } from "../icons";
import { stampPositions } from "../org/layout";
import { keepDraggedPositions, positionsFromNodes } from "../org/chartRefresh";
import { formatStamp, portraitHue, portraitInitials } from "../org/agentCard";
import { liveWorkFromIssues, workForAgent, type LiveWork } from "../org/stages";
import { rosterToFlow, teamRosterOrg, type TeamAgentData, type TeamDeptData, type TeamFlowNode } from "../org/teamLayout";
import type { Engineer, Issue, OrgNode } from "../types";
import { ChartActionsProvider, NodeTag, type FlowCommand } from "./chartActions";
import { centerSelection, type ChartFlow } from "./chartViewport";
import { floatingEdgeTypes, withFlowingEdges } from "./floatingEdge";
import { NodePorts } from "./nodePorts";
import { PropertyDrawer } from "./PropertyDrawer";

function workLine(work: LiveWork[]): string {
  const first = work[0];
  if (!first) return "";
  return work.length > 1 ? `#${first.issueNumber} +${work.length - 1}` : `#${first.issueNumber} ${first.title}`;
}

type AgentCardData = TeamAgentData & {
  duty: string;
  work: LiveWork[];
  working: boolean;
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

function RootNode({ data, selected }: { data: { label: string }; selected?: boolean }) {
  return (
    <div className={`team-node team-root${selected ? " selected" : ""}`}>
      <NodePorts />
      <NodeTag label={data.label} />
      {data.label}
    </div>
  );
}

function DeptNode({ data, selected }: { data: TeamDeptData; selected?: boolean }) {
  return (
    <div className={`team-node team-dept${selected ? " selected" : ""}`}>
      <NodePorts />
      <NodeTag label={data.label} />
      {data.label}
    </div>
  );
}

function AgentNode({ data, selected }: { data: AgentCardData; selected?: boolean }) {
  return (
    <div className={`team-node team-agent${selected ? " selected" : ""}${data.working ? " working" : ""}`} aria-selected={selected}>
      <NodePorts />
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
        <div className="team-agent-meta">
          {data.kinds.map((kind) => (
            <span key={kind} className="kind-pill">{kind}</span>
          ))}
          <span className="kind-pill">{data.source === "hired" ? "Hired" : "Plugin"}</span>
          <span className="kind-pill">{data.model}</span>
        </div>
        {data.working ? <div className="team-agent-work">{workLine(data.work)}</div> : <div className="team-agent-idle">Idle</div>}
      </div>
    </div>
  );
}

const nodeTypes = {
  teamRoot: RootNode,
  teamDept: DeptNode,
  teamAgent: AgentNode,
} satisfies NodeTypes;

function cardData(engineer: Engineer | undefined, fallback: TeamAgentData, work: LiveWork[]): AgentCardData {
  const mine = engineer ? workForAgent(engineer, work) : [];
  return {
    ...fallback,
    duty: engineer?.description || "",
    work: mine,
    working: mine.length > 0,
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
  selectedId?: string | null,
): TeamFlowNode[] {
  const byId = new Map(engineers.map((row) => [row.id, row]));
  const work = liveWorkFromIssues(issues);
  return nodes.map((node) => {
    if (node.type !== "teamAgent") {
      return { ...node, selected: node.id === selectedId };
    }
    const data = node.data as TeamAgentData;
    const engineer = byId.get(data.engineerId);
    return {
      ...node,
      selected: data.engineerId === selectedId || node.id === selectedId,
      data: cardData(engineer, data, work),
    };
  });
}

type Props = {
  engineers: Engineer[];
  issues: Issue[];
  org: OrgNode[];
  selectedId?: string | null;
  onSelect: (engineerId: string | null) => void;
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
  rfNodes: TeamFlowNode[];
  rfEdges: Edge[];
  onNodesChange: (changes: NodeChange<TeamFlowNode>[]) => void;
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
      void fitView({ padding: 0.18 });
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
      onNodeDragStop={onNodeDragStop}
      onNodeClick={onNodeClick}
      onEdgeClick={onEdgeClick}
      onPaneClick={onPaneClick}
      minZoom={0.25}
      maxZoom={1.6}
      nodesDraggable={interactive}
      nodesConnectable={false}
      elementsSelectable={interactive}
      panOnDrag
      zoomOnScroll
      proOptions={{ hideAttribution: true }}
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
  issues,
  org,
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
  const roster = useMemo(() => teamRosterOrg(org, engineers), [org, engineers]);
  const [notice, setNotice] = useState<string | null>(null);
  const [fitGeneration, setFitGeneration] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [picked, setPicked] = useState<{ kind: "node" | "edge"; id: string } | null>(null);
  const pickedRef = useRef(picked);
  const shellRef = useRef<HTMLDivElement>(null);
  const [rfNodes, setRfNodes] = useNodesState<TeamFlowNode>([]);
  const [rfEdges, setRfEdges] = useEdgesState<Edge>([]);
  const positions = useRef(new Map<string, { x: number; y: number }>());
  const draftRef = useRef(org);
  const onCommitRef = useRef(onCommit);
  const saveTimer = useRef<number | null>(null);
  const engineersRef = useRef(engineers);
  const issuesRef = useRef(issues);
  onCommitRef.current = onCommit;
  pickedRef.current = picked;
  engineersRef.current = engineers;
  issuesRef.current = issues;

  const structureKey = useMemo(
    () => roster.map((node) => `${node.id}:${node.parentId ?? ""}:${node.type}:${node.label}:${node.engineerId ?? ""}`).join("|"),
    [roster],
  );
  const issueKey = useMemo(
    () => issues.map((issue) => `${issue.number}:${issue.state}:${issue.title}`).join("|"),
    [issues],
  );

  useEffect(() => {
    const kept = keepDraggedPositions(org, positions.current);
    draftRef.current = kept;
    for (const [id, pos] of positionsFromNodes(kept)) {
      if (!positions.current.has(id)) positions.current.set(id, pos);
    }
  }, [org]);

  useEffect(() => {
    const source = keepDraggedPositions(draftRef.current, positions.current);
    const flow = rosterToFlow(source, engineersRef.current, positions.current);
    setRfNodes((current) => {
      const live = new Map(current.map((node) => [node.id, node.position]));
      const next = flow.nodes.map((node) => {
        const kept = positions.current.get(node.id) ?? live.get(node.id);
        if (kept) positions.current.set(node.id, kept);
        else positions.current.set(node.id, node.position);
        return kept ? { ...node, position: kept } : node;
      });
      return decorateNodes(next, engineersRef.current, issuesRef.current, selectedId);
    });
    setRfEdges(withFlowingEdges(flow.edges, pickedRef.current));
  }, [structureKey, selectedId, setRfNodes, setRfEdges]);

  useEffect(() => {
    setRfNodes((current) =>
      decorateNodes(
        current.map((node) => {
          const pos = positions.current.get(node.id);
          return pos ? { ...node, position: pos } : node;
        }),
        engineers,
        issues,
        selectedId,
      ),
    );
  }, [issueKey, issues, engineers, selectedId, setRfNodes]);

  useEffect(() => {
    setRfEdges((current) => withFlowingEdges(current, picked));
  }, [picked, setRfEdges]);

  useEffect(() => {
    if (!roster.length) return;
    setFitGeneration((current) => (current === 0 ? 1 : current));
  }, [roster.length]);

  async function persist(next: OrgNode[]) {
    const previous = draftRef.current;
    draftRef.current = next;
    try {
      await onCommitRef.current(next);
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
      return stamped ? { ...node, x: stamped.x, y: stamped.y } : node;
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
    setRfNodes((current) => applyNodeChanges(changes, current));
    for (const change of changes) {
      if (change.type === "position" && change.position) positions.current.set(change.id, change.position);
    }
  }

  const onNodeClick: NodeMouseHandler = (_event, node) => {
    setPicked({ kind: "node", id: node.id });
    setDrawerOpen(true);
    const engineerId = (node.data as TeamAgentData).engineerId;
    if (engineerId) onSelect(engineerId);
  };

  const onEdgeClick: EdgeMouseHandler = (_event, edge) => {
    setPicked({ kind: "edge", id: edge.id });
    setDrawerOpen(true);
  };

  const selectedEngineer = engineers.find((row) => row.id === selectedId) || null;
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
    <ChartActionsProvider value={{ onTag }}>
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
        <div className="chart chart-shell" ref={shellRef}>
          <ReactFlowProvider>
            <ChartCanvas
              rfNodes={rfNodes}
              rfEdges={rfEdges}
              onNodesChange={onNodesChange}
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
            {picked?.kind === "edge" && selectedEdge ? (
              <p>
                {selectedEdge.source} → {selectedEdge.target}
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
    </ChartActionsProvider>
  );
}
