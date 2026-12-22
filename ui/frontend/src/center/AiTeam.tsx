import { useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  addEdge,
  reconnectEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type NodeMouseHandler,
  type NodeTypes,
  type OnReconnect,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { icons } from "../icons";
import { ChartActionsProvider, NodeTag, type FlowCommand } from "./chartActions";
import { centerSelection, type ChartFlow } from "./chartViewport";
import { applyParent, clearParents } from "../org/layout";
import { mergeTeamOrg, nodeBox, teamToFlow, type TeamAgentData, type TeamDeptData, type TeamFlowNode } from "../org/teamLayout";
import type { Engineer, OrgNode } from "../types";

function RootNode({ data, selected }: { data: { label: string }; selected?: boolean }) {
  return (
    <div className={`team-node team-root${selected ? " selected" : ""}`}>
      <NodeTag label={data.label} />
      <Handle type="source" position={Position.Bottom} />
      {data.label}
    </div>
  );
}

function DeptNode({ data, selected }: { data: TeamDeptData; selected?: boolean }) {
  return (
    <div className={`team-node team-dept${selected ? " selected" : ""}`}>
      <NodeTag label={data.label} />
      <Handle type="target" position={Position.Top} />
      {data.label}
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

function AgentNode({ data, selected }: { data: TeamAgentData; selected?: boolean }) {
  return (
    <div className={`team-node team-agent${selected ? " selected" : ""}`} aria-selected={selected}>
      <NodeTag label={data.name} />
      <Handle type="target" position={Position.Top} />
      <div className="team-agent-name">{data.name}</div>
      <div className="team-agent-role">{data.role}</div>
      <div className="team-agent-dept">{data.department}</div>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

const nodeTypes = {
  teamRoot: RootNode,
  teamDept: DeptNode,
  teamAgent: AgentNode,
} satisfies NodeTypes;

type Props = {
  engineers: Engineer[];
  org: OrgNode[];
  selectedId?: string | null;
  onSelect: (engineerId: string) => void;
  onHire: () => void;
  onEdit: (engineerId: string) => void;
  onCommit: (nodes: OrgNode[]) => Promise<void>;
  onTag: (label: string) => void;
  flowCommand?: FlowCommand | null;
  flowTick?: number;
  interactive?: boolean;
};

function TeamCanvas({
  engineers,
  org,
  selectedId,
  onSelect,
  onEdit,
  onCommit,
  flowCommand,
  flowTick,
  interactive = true,
}: Omit<Props, "onHire" | "onTag">) {
  const merged = useMemo(() => mergeTeamOrg(org, engineers), [org, engineers]);
  const base = useMemo(() => teamToFlow(org, engineers), [org, engineers]);
  const [nodes, setNodes, onNodesChange] = useNodesState(base.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(base.edges);
  const [picked, setPicked] = useState<{ kind: "node" | "edge"; id: string } | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const draftRef = useRef(merged);
  const shellRef = useRef<HTMLDivElement>(null);
  const flow = useReactFlow();
  const flowRef = useRef(flow);
  const { setViewport, zoomIn, zoomOut, fitView } = flow;
  draftRef.current = merged;
  flowRef.current = flow;

  useEffect(() => {
    setNodes(
      base.nodes.map((node) => {
        if (node.type !== "teamAgent") return { ...node, selected: false, zIndex: 2 };
        const data = node.data as TeamAgentData;
        return {
          ...node,
          selected: data.engineerId === selectedId,
          zIndex: 2,
        };
      }),
    );
    setEdges(base.edges.map((edge) => ({ ...edge, type: "smoothstep", reconnectable: true })));
  }, [base.nodes, base.edges, selectedId, setNodes, setEdges]);

  useEffect(() => {
    const zoom = 0.85;
    const pad = 16;
    function teamBounds(flowNodes: TeamFlowNode[]) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      for (const node of flowNodes) {
        const box = nodeBox(node);
        minX = Math.min(minX, box.x);
        minY = Math.min(minY, box.y);
        maxX = Math.max(maxX, box.x + box.w);
      }
      return { x: minX, y: minY, width: Math.max(1, maxX - minX) };
    }
    function pinTop(width: number) {
      const bounds = teamBounds(base.nodes);
      const fit = Math.min(zoom, Math.max(0.7, (width - 32) / bounds.width));
      const x = (width - bounds.width * fit) / 2 - bounds.x * fit;
      const y = pad - bounds.y * fit;
      void setViewport({ x, y, zoom: fit });
    }
    const frame = window.requestAnimationFrame(() => {
      const pane = document.querySelector(".team-pane .react-flow");
      const width = pane instanceof HTMLElement ? pane.clientWidth : 0;
      pinTop(width > 40 ? width : 800);
    });
    const onResize = () => {
      const pane = document.querySelector(".team-pane .react-flow");
      pinTop(pane instanceof HTMLElement ? pane.clientWidth : 800);
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", onResize);
    };
  }, [setViewport, base.nodes]);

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
    if (node.type !== "teamAgent") return;
    const data = node.data as TeamAgentData;
    if (data.engineerId) onSelect(data.engineerId);
  };

  const selectedNode = nodes.find((node) => node.id === picked?.id);
  const selectedEdge = edges.find((edge) => edge.id === picked?.id);
  const animatedEdges = edges.map((edge) => {
    const hot = picked?.kind === "node" && (edge.source === picked.id || edge.target === picked.id);
    return {
      ...edge,
      animated: hot,
      style: hot ? { stroke: "#00e5ff", strokeWidth: 2 } : { stroke: "rgba(168, 206, 255, 0.62)", strokeWidth: 1 },
    };
  });

  function persist(next: OrgNode[]) {
    draftRef.current = next;
    void onCommit(next);
  }

  function onConnect(connection: Connection) {
    if (!connection.source || !connection.target) return;
    setEdges((current) => addEdge({ ...connection, type: "smoothstep", reconnectable: true }, current));
    persist(applyParent(draftRef.current, connection.source, connection.target));
  }

  const onReconnect: OnReconnect = (oldEdge, connection) => {
    if (!connection.source || !connection.target) return;
    setEdges((current) => reconnectEdge(oldEdge, connection, current));
    persist(applyParent(draftRef.current, connection.source, connection.target));
  };

  return (
    <div className="chart-shell" ref={shellRef}>
      <ReactFlow
        nodes={nodes}
        edges={animatedEdges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onReconnect={onReconnect}
        onNodeClick={onNodeClick}
        onEdgeClick={(_event, edge: Edge) => {
          setPicked({ kind: "edge", id: edge.id });
          setDrawerOpen(true);
        }}
        onPaneClick={() => {
          setPicked(null);
          setDrawerOpen(false);
        }}
        defaultViewport={{ x: 16, y: 16, zoom: 0.85 }}
        minZoom={0.4}
        maxZoom={1.6}
        proOptions={{ hideAttribution: true }}
        nodesDraggable={interactive}
        nodesConnectable={interactive}
        edgesReconnectable={interactive}
        elementsSelectable={interactive}
        panOnScroll
        deleteKeyCode={["Backspace", "Delete"]}
      >
        <Background color="rgba(168, 206, 255, 0.32)" />
        <Controls />
        <MiniMap pannable zoomable position="bottom-right" bgColor="#0c2240" maskColor="rgba(6, 16, 32, 0.55)" nodeColor="#9ec4ff" />
      </ReactFlow>
      {picked && drawerOpen ? (
        <aside className="prop-drawer" aria-label="Properties">
          <div className="prop-drawer-head">
            <h2>Properties</h2>
            <button type="button" className="icon-btn" aria-label="Hide properties" onClick={() => setDrawerOpen(false)}>
              {icons.hide}
            </button>
          </div>
          {picked.kind === "node" && selectedNode ? (
            <>
              <label>
                Name
                <input
                  defaultValue={String((selectedNode.data as { name?: string; label?: string }).name || (selectedNode.data as { label?: string }).label || "")}
                  key={selectedNode.id}
                  onBlur={(event) => {
                    const value = event.target.value.trim();
                    if (!value) return;
                    setNodes((current) =>
                      current.map((node) =>
                        node.id === selectedNode.id
                          ? { ...node, data: { ...node.data, name: value, label: value } }
                          : node,
                      ),
                    );
                    persist(draftRef.current.map((node) => (node.id === selectedNode.id ? { ...node, label: value } : node)));
                  }}
                />
              </label>
              {selectedNode.type === "teamAgent" ? (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => onEdit((selectedNode.data as TeamAgentData).engineerId)}
                >
                  Edit engineer
                </button>
              ) : null}
            </>
          ) : null}
          {picked.kind === "edge" && selectedEdge ? (
            <>
              <p>
                {selectedEdge.source} → {selectedEdge.target}
              </p>
              <button
                type="button"
                className="danger"
                onClick={() => {
                  setEdges((current) => current.filter((edge) => edge.id !== selectedEdge.id));
                  persist(clearParents(draftRef.current, [selectedEdge.target]));
                  setPicked(null);
                }}
              >
                Delete edge
              </button>
            </>
          ) : null}
        </aside>
      ) : null}
    </div>
  );
}

export function AiTeam({
  engineers,
  org,
  selectedId,
  onSelect,
  onHire,
  onEdit,
  onCommit,
  onTag,
  flowCommand,
  flowTick,
  interactive,
}: Props) {
  return (
    <ChartActionsProvider value={{ onTag }}>
      <div className="pane-body team-pane">
        <button type="button" className="hire-fab" onClick={onHire} aria-label="Hire Engineer" title="Hire Engineer">
          {icons.hire}
          <span>Hire Engineer</span>
        </button>
        {!engineers.length ? (
          <p className="pane-empty">No engineers. Hire one to extend the plugin team.</p>
        ) : (
          <div className="chart">
            <ReactFlowProvider>
              <TeamCanvas
                engineers={engineers}
                org={org}
                selectedId={selectedId}
                onSelect={onSelect}
                onEdit={onEdit}
                onCommit={onCommit}
                flowCommand={flowCommand}
                flowTick={flowTick}
                interactive={interactive}
              />
            </ReactFlowProvider>
          </div>
        )}
      </div>
    </ChartActionsProvider>
  );
}
