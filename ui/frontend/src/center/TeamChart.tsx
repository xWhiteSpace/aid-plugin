import { useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type NodeMouseHandler,
  type NodeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { api } from "../api";
import { icons } from "../icons";
import {
  povToFlow,
  type AgentNodeData,
  type ChartPov,
  type DutyNodeData,
  type PovNode,
  type StageNodeData,
} from "../org/povLayout";
import { formatStamp, portraitHue, portraitInitials } from "../org/agentCard";
import type { Engineer, Issue } from "../types";
import { ChartActionsProvider, NodeTag, type FlowCommand } from "./chartActions";
import { centerSelection, type ChartFlow } from "./chartViewport";

const POVS: Array<{ id: ChartPov; label: string; icon: keyof typeof icons }> = [
  { id: "ai", label: "AI view", icon: "team" },
  { id: "responsibility", label: "Responsibility view", icon: "responsibility" },
  { id: "stage", label: "Stage view", icon: "stage" },
];

function workLine(work: { issueNumber: number; title: string }[]): string {
  const first = work[0];
  if (!first) return "";
  return work.length > 1 ? `#${first.issueNumber} +${work.length - 1}` : `#${first.issueNumber} ${first.title}`;
}

function RootNode({ data, selected }: { data: { label: string }; selected?: boolean }) {
  return (
    <div className={`team-node team-root${selected ? " selected" : ""}`}>
      <NodeTag label={data.label} />
      <Handle type="source" position={Position.Bottom} />
      {data.label}
    </div>
  );
}

function AgentPortrait({ data }: { data: Pick<AgentNodeData, "name" | "engineerId" | "picture"> }) {
  if (data.picture) {
    return <img className="id-portrait" src={data.picture} alt="" />;
  }
  return (
    <div className="id-portrait" style={{ background: `hsl(${portraitHue(data.engineerId)} 42% 32%)` }} aria-hidden="true">
      {portraitInitials(data.name)}
    </div>
  );
}

function AgentNode({ data, selected }: { data: AgentNodeData; selected?: boolean }) {
  return (
    <div className={`team-node team-agent${selected ? " selected" : ""}${data.working ? " working" : ""}`} aria-selected={selected}>
      <div className="id-card-motion">
        <NodeTag label={data.name} />
        <Handle type="target" position={Position.Top} />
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
        <Handle type="source" position={Position.Bottom} />
      </div>
    </div>
  );
}

function StageNode({ data, selected }: { data: StageNodeData; selected?: boolean }) {
  return (
    <div className={`team-node team-stage${selected ? " selected" : ""}${data.working ? " working" : ""}`}>
      <NodeTag label={data.process} />
      <Handle type="target" position={Position.Top} />
      <span className="id-card-class">{data.nodeClass}</span>
      <strong>{data.process}</strong>
      <div className="team-agent-duty">{data.title}</div>
      {data.working ? <div className="team-agent-work">{workLine(data.work)}</div> : null}
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

function DutyNode({ data, selected }: { data: DutyNodeData; selected?: boolean }) {
  return (
    <div className={`team-node team-duty${selected ? " selected" : ""}${data.working ? " working" : ""}`}>
      <NodeTag label={data.label} />
      <Handle type="target" position={Position.Top} />
      <span className="id-card-class">{data.nodeClass}</span>
      <strong>{data.label}</strong>
      <div className="team-agent-duty">{data.detail}</div>
      {data.working ? <div className="team-agent-work">{workLine(data.work)}</div> : null}
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

const nodeTypes = {
  povRoot: RootNode,
  povAgent: AgentNode,
  povStage: StageNode,
  povDuty: DutyNode,
} satisfies NodeTypes;

type Props = {
  engineers: Engineer[];
  issues: Issue[];
  owner: string;
  repo: string;
  defaultPov: ChartPov;
  selectedEngineer?: string | null;
  onSelectEngineer: (engineerId: string) => void;
  onEdit: (engineerId: string) => void;
  flowCommand?: FlowCommand | null;
  flowTick?: number;
  interactive?: boolean;
};

function ChartCanvas({
  engineers,
  issues,
  owner,
  repo,
  defaultPov,
  selectedEngineer,
  onSelectEngineer,
  onEdit,
  flowCommand,
  flowTick,
  interactive = true,
}: Props) {
  const [pov, setPov] = useState<ChartPov>(defaultPov);
  const [liveIssues, setLiveIssues] = useState(issues);
  const base = useMemo(() => povToFlow(pov, engineers, liveIssues), [pov, engineers, liveIssues]);
  const [nodes, setNodes, onNodesChange] = useNodesState(base.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(base.edges);
  const [picked, setPicked] = useState<{ kind: "node" | "edge"; id: string } | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const shellRef = useRef<HTMLDivElement>(null);
  const flow = useReactFlow();
  const flowRef = useRef(flow);
  const { zoomIn, zoomOut, fitView } = flow;
  flowRef.current = flow;

  useEffect(() => {
    setLiveIssues(issues);
  }, [issues]);

  useEffect(() => {
    let stop = false;
    const tick = () => {
      void api.issues(owner, repo).then((result) => {
        if (!stop) setLiveIssues(result.issues);
      }).catch(() => undefined);
    };
    const timer = window.setInterval(tick, 8000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [owner, repo]);

  useEffect(() => {
    setNodes(base.nodes.map((node) => ({ ...node, selected: node.id === picked?.id || (node.data as AgentNodeData).engineerId === selectedEngineer })));
    setEdges(base.edges);
  }, [base.nodes, base.edges, picked?.id, selectedEngineer, setNodes, setEdges]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      void fitView({ padding: 0.18 });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pov, fitView, base.nodes.length]);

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
  }, [picked, drawerOpen]);

  const onNodeClick: NodeMouseHandler = (_event, node) => {
    setPicked({ kind: "node", id: node.id });
    setDrawerOpen(true);
    const engineerId = (node.data as AgentNodeData).engineerId;
    if (engineerId) onSelectEngineer(engineerId);
  };

  const selectedNode = nodes.find((node) => node.id === picked?.id) as PovNode | undefined;
  const selectedEdge = edges.find((edge) => edge.id === picked?.id);

  return (
    <div className="chart-shell" ref={shellRef}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={onNodeClick}
        onEdgeClick={(_event, edge) => {
          setPicked({ kind: "edge", id: edge.id });
          setDrawerOpen(true);
        }}
        onPaneClick={() => {
          setPicked(null);
          setDrawerOpen(false);
        }}
        minZoom={0.25}
        maxZoom={1.6}
        proOptions={{ hideAttribution: true }}
        nodesDraggable={interactive}
        nodesConnectable={false}
        elementsSelectable={interactive}
        panOnDrag
        zoomOnScroll
      >
        <Background color="rgba(168, 206, 255, 0.32)" />
        <Controls />
        <MiniMap pannable zoomable position="bottom-right" bgColor="#0c2240" maskColor="rgba(6, 16, 32, 0.55)" nodeColor="#9ec4ff" />
      </ReactFlow>
      <div className="chart-pov" role="group" aria-label="Chart view">
        {POVS.map((item) => (
          <button
            key={item.id}
            type="button"
            className="chart-pov-btn"
            aria-pressed={pov === item.id}
            aria-label={item.label}
            title={item.label}
            onClick={() => {
              setPov(item.id);
              setPicked(null);
              setDrawerOpen(false);
            }}
          >
            {icons[item.icon]}
          </button>
        ))}
      </div>
      {picked && drawerOpen && selectedNode ? (
        <aside className="prop-drawer" aria-label="Properties">
          <div className="prop-drawer-head">
            <h2>Properties</h2>
            <button type="button" className="icon-btn" aria-label="Hide properties" onClick={() => setDrawerOpen(false)}>
              {icons.hide}
            </button>
          </div>
          {selectedNode.type === "povAgent" ? (
            <AgentDrawer data={selectedNode.data as AgentNodeData} onEdit={onEdit} />
          ) : null}
          {selectedNode.type === "povStage" ? <StageDrawer data={selectedNode.data as StageNodeData} /> : null}
          {selectedNode.type === "povDuty" ? <DutyDrawer data={selectedNode.data as DutyNodeData} /> : null}
          {selectedNode.type === "povRoot" ? <p>A.I.D team</p> : null}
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
  );
}

function ContractBlock({ label, text }: { label: string; text: string }) {
  return (
    <section className="id-contract">
      <h3>{label}</h3>
      <p>{text.trim() || `No ${label.toLowerCase()} rules`}</p>
    </section>
  );
}

function AgentDrawer({ data, onEdit }: { data: AgentNodeData; onEdit: (engineerId: string) => void }) {
  return (
    <div className="id-card-full">
      <div className="id-card-head">
        <AgentPortrait data={data} />
        <div className="id-card-who">
          <p className="team-agent-name">{data.name}</p>
          <p className="id-card-id">ID {data.idNumber}</p>
          <p className="id-card-class">{data.nodeClass}</p>
        </div>
      </div>
      <p>Created by {data.createdBy}</p>
      <p>Last updated {formatStamp(data.updatedAt)}</p>
      <p>{data.duty || "No description"}</p>
      <p>Kind {data.kinds.join(" · ") || "No V-model kinds"}</p>
      <p>Source {data.source === "hired" ? "Hired" : "Plugin"}</p>
      <p>Model {data.model}</p>
      <p>Skills {data.skills.join(" · ") || "No skills"}</p>
      <p>Tools {data.tools.join(" · ") || "No confirmed tools"}</p>
      <p>{data.stages.length ? data.stages.join(" · ") : "Support"}</p>
      {data.work.length ? (
        <ul className="chart-work-list">
          {data.work.map((row) => (
            <li key={row.issueNumber}>#{row.issueNumber} {row.title}</li>
          ))}
        </ul>
      ) : (
        <p>Idle</p>
      )}
      <ContractBlock label="Org" text={data.instructionsOrg} />
      <ContractBlock label="Org custom" text={data.instructionsOrgCustom} />
      <ContractBlock label="Project" text={data.instructionsProj} />
      <ContractBlock label="Team" text={data.instructionsTeam} />
      <section className="id-contract">
        <h3>Known expertise</h3>
        <p>{data.instructionsExpertise.trim() || "No known expertise"}</p>
      </section>
      <button type="button" className="secondary" onClick={() => onEdit(data.engineerId)}>
        Edit engineer
      </button>
    </div>
  );
}

function StageDrawer({ data }: { data: StageNodeData }) {
  return (
    <>
      <p className="team-agent-name">{data.process}</p>
      <p>{data.nodeClass}</p>
      <p>{data.title}</p>
      <p>{data.owners.join(" · ")}</p>
      {data.work.length ? (
        <ul className="chart-work-list">
          {data.work.map((row) => (
            <li key={row.issueNumber}>#{row.issueNumber} {row.title}</li>
          ))}
        </ul>
      ) : (
        <p>Idle</p>
      )}
    </>
  );
}

function DutyDrawer({ data }: { data: DutyNodeData }) {
  return (
    <>
      <p className="team-agent-name">{data.label}</p>
      <p>{data.nodeClass}</p>
      <p>{data.detail}</p>
      {data.work.length ? (
        <ul className="chart-work-list">
          {data.work.map((row) => (
            <li key={row.issueNumber}>#{row.issueNumber} {row.title}</li>
          ))}
        </ul>
      ) : (
        <p>Idle</p>
      )}
    </>
  );
}

export function TeamChart(props: Props & { onTag: (label: string) => void; onHire?: () => void }) {
  return (
    <ChartActionsProvider value={{ onTag: props.onTag }}>
      <div className={`pane-body ${props.defaultPov === "stage" ? "hierarchy-pane" : "team-pane"}`}>
        {props.onHire ? (
          <button type="button" className="hire-fab" onClick={props.onHire} aria-label="Hire Engineer" title="Hire Engineer">
            {icons.hire}
            <span>Hire Engineer</span>
          </button>
        ) : null}
        {!props.engineers.length ? (
          <p className="pane-empty">No engineers. Hire one to extend the plugin team.</p>
        ) : (
          <div className="chart">
            <ReactFlowProvider>
              <ChartCanvas {...props} />
            </ReactFlowProvider>
          </div>
        )}
      </div>
    </ChartActionsProvider>
  );
}
