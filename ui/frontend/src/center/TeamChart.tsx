import { useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type NodeMouseHandler,
  type NodeTypes,
  type Viewport,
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
import { ChartActionsProvider, NodeTag, useChartActions, type FlowCommand } from "./chartActions";
import { centerSelection, type ChartFlow } from "./chartViewport";
import { floatingEdgeTypes, withFlowingEdges } from "./floatingEdge";
import { NodePorts } from "./nodePorts";
import { ChartCardProvider, ChartCardShell } from "./chartCard";
import { ChartChrome, SHARED_FLOW } from "./chartChrome";
import { applyCardChrome } from "./chartDecorate";
import { helperLinesFor, type HelperLines } from "./chartHelperLines";
import { cloneSnapshot, createHistory, pushHistory, redoHistory, undoHistory, type HistoryState } from "./chartHistory";
import { pastePlan, type CopyCard } from "./chartCopy";
import { useChartPeers, useChartSession } from "./useChartSession";
import { useChartKeys } from "./useChartKeys";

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

function RootNode({ id, data, selected }: { id: string; data: { label: string }; selected?: boolean }) {
  return (
    <ChartCardShell id={id} selected={selected}>
      <div className={`team-node team-root chart-drag-handle${selected ? " selected" : ""}`}>
        <NodePorts />
        <NodeTag label={data.label} />
        {data.label}
      </div>
    </ChartCardShell>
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

function AgentNode({ id, data, selected }: { id: string; data: AgentNodeData; selected?: boolean }) {
  return (
    <ChartCardShell id={id} selected={selected}>
      <div className={`team-node team-agent${selected ? " selected" : ""}${data.working ? " working" : ""}`} aria-selected={selected}>
        <NodePorts />
        <div className="id-card-motion">
          <div className="chart-drag-handle">
            <NodeTag label={data.name} />
            <div className="id-card-head">
              <AgentPortrait data={data} />
              <div className="id-card-who">
                <div className="team-agent-name">{data.name}</div>
                <div className="id-card-id">ID {data.idNumber}</div>
                <div className="id-card-class">{data.nodeClass}</div>
              </div>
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
    </ChartCardShell>
  );
}

function StageNode({ id, data, selected }: { id: string; data: StageNodeData; selected?: boolean }) {
  return (
    <ChartCardShell id={id} selected={selected}>
      <div className={`team-node team-stage${selected ? " selected" : ""}${data.working ? " working" : ""}`}>
        <NodePorts />
        <div className="chart-drag-handle">
          <NodeTag label={data.process} />
          <span className="id-card-class">{data.nodeClass}</span>
          <strong>{data.process}</strong>
        </div>
        <div className="team-agent-duty">{data.title}</div>
        {data.working ? <div className="team-agent-work">{workLine(data.work)}</div> : null}
      </div>
    </ChartCardShell>
  );
}

function DutyNode({ id, data, selected }: { id: string; data: DutyNodeData; selected?: boolean }) {
  return (
    <ChartCardShell id={id} selected={selected}>
      <div className={`team-node team-duty${selected ? " selected" : ""}${data.working ? " working" : ""}`}>
        <NodePorts />
        <div className="chart-drag-handle">
          <NodeTag label={data.label} />
          <span className="id-card-class">{data.nodeClass}</span>
          <strong>{data.label}</strong>
        </div>
        <div className="team-agent-duty">{data.detail}</div>
        {data.working ? <div className="team-agent-work">{workLine(data.work)}</div> : null}
      </div>
    </ChartCardShell>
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
  onInteractiveChange?: (next: boolean) => void;
};

function ChartCanvas({
  engineers,
  issues,
  owner,
  repo,
  defaultPov,
  onSelectEngineer,
  onEdit,
  flowCommand,
  flowTick,
  interactive = true,
  onInteractiveChange,
}: Props) {
  const session = useChartSession(`team-${defaultPov}`);
  const { onTag } = useChartActions();
  const [pov, setPov] = useState<ChartPov>(defaultPov);
  const [liveIssues, setLiveIssues] = useState(issues);
  const base = useMemo(() => povToFlow(pov, engineers, liveIssues), [pov, engineers, liveIssues]);
  const [nodes, setNodes, onNodesChange] = useNodesState(base.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(base.edges);
  const [picked, setPicked] = useState<{ kind: "node" | "edge"; id: string } | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [helperLines, setHelperLines] = useState<HelperLines | null>(null);
  const [, setHistory] = useState<HistoryState<Array<[string, { x: number; y: number }]>>>(() => createHistory([]));
  const shellRef = useRef<HTMLDivElement>(null);
  const flow = useReactFlow();
  const flowRef = useRef(flow);
  const { zoomIn, zoomOut, fitView, setViewport } = flow;
  const restored = useRef(false);
  const savedViewportRef = useRef(session.local.viewport);
  savedViewportRef.current = session.local.viewport;
  const clipboard = useRef<CopyCard[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  flowRef.current = flow;
  const publishPeers = useChartPeers(`team-${defaultPov}`, session.sender, (remote) => {
    setNodes((current) => current.map((node) => (remote[node.id] ? { ...node, position: remote[node.id] } : node)));
  });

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
    setNodes((current) => {
      const keep = new Set(current.filter((node) => node.selected).map((node) => node.id));
      if (picked?.kind === "node" && keep.size <= 1) {
        keep.clear();
        keep.add(picked.id);
      }
      return applyCardChrome(
        base.nodes.map((node) => ({
          ...node,
          selected: keep.has(node.id),
        })),
        session.local.sizes,
      );
    });
    setEdges(withFlowingEdges(base.edges, picked, session.local.edgeShape));
  }, [base.nodes, base.edges, picked, session.local.sizes, session.local.edgeShape, setNodes, setEdges]);

  useEffect(() => {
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
  }, [pov, fitView, base.nodes.length, setViewport]);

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

  const onNodeClick: NodeMouseHandler = (event, node) => {
    if (!event.shiftKey) {
      setNodes((current) => current.map((item) => ({ ...item, selected: item.id === node.id })));
    }
    setPicked({ kind: "node", id: node.id });
    setDrawerOpen(true);
    const engineerId = (node.data as AgentNodeData).engineerId;
    if (engineerId) onSelectEngineer(engineerId);
  };

  const selectedNode = nodes.find((node) => node.id === picked?.id) as PovNode | undefined;
  const selectedEdge = edges.find((edge) => edge.id === picked?.id);

  function snapshotPositions() {
    return nodes.map((node) => [node.id, node.position] as [string, { x: number; y: number }]);
  }

  useChartKeys({
    enabled: () => Boolean(shellRef.current && shellRef.current.getBoundingClientRect().width > 0),
    onFind: () => window.dispatchEvent(new CustomEvent("aid-chart-find", { detail: `team-${defaultPov}` })),
    onSelectAll: () => setNodes((current) => current.map((node) => ({ ...node, selected: true }))),
    onUndo: () => {
      setHistory((current) => {
        const next = undoHistory(current);
        if (next !== current) {
          const map = new Map(next.present);
          setNodes((nodesNow) => nodesNow.map((node) => (map.get(node.id) ? { ...node, position: map.get(node.id)! } : node)));
        }
        return next;
      });
    },
    onRedo: () => {
      setHistory((current) => {
        const next = redoHistory(current);
        if (next !== current) {
          const map = new Map(next.present);
          setNodes((nodesNow) => nodesNow.map((node) => (map.get(node.id) ? { ...node, position: map.get(node.id)! } : node)));
        }
        return next;
      });
    },
    onCopy: () => {
      clipboard.current = nodes
        .filter((node) => node.selected || node.id === picked?.id)
        .map((node) => ({
          id: node.id,
          label: String((node.data as { label?: string; name?: string }).label || (node.data as { name?: string }).name || node.id),
          engineerId: (node.data as AgentNodeData).engineerId,
          source: (node.data as AgentNodeData).source,
          x: node.position.x,
          y: node.position.y,
        }));
    },
    onPaste: () => {
      const plan = pastePlan(clipboard.current, nodes.map((node) => node.id));
      if (plan.notices.length) setNotice(plan.notices.join(" "));
      const layoutIds = new Set(clipboard.current.filter((card) => !card.engineerId).map((card) => card.id));
      if (!layoutIds.size) return;
      setHistory((current) => pushHistory(current, cloneSnapshot(snapshotPositions())));
      setNodes((current) =>
        current.map((node) =>
          layoutIds.has(node.id) ? { ...node, position: { x: node.position.x + 32, y: node.position.y + 32 } } : node,
        ),
      );
    },
    onDuplicate: () => {
      clipboard.current = nodes
        .filter((node) => node.selected || node.id === picked?.id)
        .map((node) => ({
          id: node.id,
          label: String((node.data as { label?: string; name?: string }).label || (node.data as { name?: string }).name || node.id),
          engineerId: (node.data as AgentNodeData).engineerId,
          source: (node.data as AgentNodeData).source,
          x: node.position.x,
          y: node.position.y,
        }));
      const plan = pastePlan(clipboard.current, nodes.map((node) => node.id));
      if (plan.notices.length) setNotice(plan.notices.join(" "));
    },
    onShortcuts: () => session.setShortcutsOpen(!session.shortcutsOpen),
    onEscape: () => {
      if (session.menu || session.shortcutsOpen || document.querySelector(".chart-find-pop, .chart-more-menu, .chart-shortcuts")) {
        session.setMenu(null);
        session.setShortcutsOpen(false);
        return;
      }
      setPicked(null);
      setDrawerOpen(false);
      setNodes((current) => current.map((node) => (node.selected ? { ...node, selected: false } : node)));
    },
  });

  return (
    <div className="chart-shell" ref={shellRef} data-chart-id={`team-${defaultPov}`}>
      {notice ? (
        <span className="chart-alert" role="alert">
          {notice}
        </span>
      ) : null}
      <ChartCardProvider
        value={{
          interactive,
          sizes: session.local.sizes,
          rotations: session.local.rotations,
          onSize: session.setSize,
          onRotate: session.setRotation,
        }}
      >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={floatingEdgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={onNodeClick}
        onNodeDoubleClick={(_event, node) => {
          const engineerId = (node.data as AgentNodeData).engineerId;
          if (engineerId) onEdit(engineerId);
          else {
            setPicked({ kind: "node", id: node.id });
            setDrawerOpen(true);
          }
        }}
        onEdgeClick={(_event, edge) => {
          setPicked({ kind: "edge", id: edge.id });
          setDrawerOpen(true);
        }}
        onPaneClick={() => {
          setPicked(null);
          setDrawerOpen(false);
          session.setMenu(null);
          setNodes((current) => current.map((node) => (node.selected ? { ...node, selected: false } : node)));
        }}
        onNodeDragStart={() => setHistory((current) => pushHistory(current, cloneSnapshot(snapshotPositions())))}
        onNodeDrag={(_event, node) => {
          setHelperLines(
            helperLinesFor(
              { id: node.id, x: node.position.x, y: node.position.y, w: 200, h: 80 },
              nodes.filter((item) => item.id !== node.id).map((item) => ({ id: item.id, x: item.position.x, y: item.position.y, w: 200, h: 80 })),
            ),
          );
        }}
        onNodeDragStop={() => {
          setHelperLines(null);
          publishPeers(Object.fromEntries(nodes.map((node) => [node.id, node.position])));
        }}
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
        onMoveEnd={(_event: unknown, viewport: Viewport) => session.setViewport(viewport)}
        snapToGrid={session.local.snap}
        nodesDraggable={interactive}
        nodesConnectable={false}
        elementsSelectable={interactive}
        aria-label="Team chart"
        {...SHARED_FLOW}
      >
        <Background color="rgba(168, 206, 255, 0.32)" />
        <Controls onInteractiveChange={onInteractiveChange} />
        <ChartChrome
          chartId={`team-${defaultPov}`}
          nodes={nodes}
          edges={edges}
          interactive={interactive}
          minimap={session.local.minimap}
          snap={session.local.snap}
          edgeShape={session.local.edgeShape}
          shortcutsOpen={session.shortcutsOpen}
          draw={session.draw}
          erase={session.erase}
          strokes={session.local.strokes}
          helperLines={helperLines}
          canEditEdges={false}
          onMinimap={session.setMinimap}
          onSnap={session.setSnap}
          onEdgeShape={session.setEdgeShape}
          onShortcuts={session.setShortcutsOpen}
          onDraw={session.setDraw}
          onErase={session.setErase}
          onStrokes={session.setStrokes}
          onTidy={() => {
            setHistory((current) => pushHistory(current, cloneSnapshot(snapshotPositions())));
            setNodes(applyCardChrome(base.nodes, session.local.sizes));
            void fitView({ padding: 0.18 });
          }}
          onFitSelection={() => {
            const ids = nodes.filter((node) => node.selected).map((node) => ({ id: node.id }));
            if (ids.length) void fitView({ nodes: ids, padding: 0.3, duration: 220 });
          }}
          onUndo={() => {
            setHistory((current) => {
              const next = undoHistory(current);
              if (next !== current) {
                const map = new Map(next.present);
                setNodes((nodesNow) => nodesNow.map((node) => (map.get(node.id) ? { ...node, position: map.get(node.id)! } : node)));
              }
              return next;
            });
          }}
          onRedo={() => {
            setHistory((current) => {
              const next = redoHistory(current);
              if (next !== current) {
                const map = new Map(next.present);
                setNodes((nodesNow) => nodesNow.map((node) => (map.get(node.id) ? { ...node, position: map.get(node.id)! } : node)));
              }
              return next;
            });
          }}
          onFindJump={(id) => {
            setPicked({ kind: "node", id });
            setDrawerOpen(true);
          }}
          onTag={onTag}
          onEdit={(id) => {
            const node = nodes.find((item) => item.id === id);
            const engineerId = (node?.data as AgentNodeData | undefined)?.engineerId;
            if (engineerId) onEdit(engineerId);
          }}
          picked={picked}
          menu={session.menu}
          onMenu={session.setMenu}
        />
      </ReactFlow>
      </ChartCardProvider>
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
    <ChartActionsProvider value={{ onTag: props.onTag, canEditEdges: false }}>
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
