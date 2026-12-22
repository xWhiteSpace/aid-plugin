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
import { applyParent, clearParents } from "../org/layout";
import { mergeTeamOrg, nodeBox, teamToFlow, type TeamAgentData, type TeamDeptData, type TeamFlowNode } from "../org/teamLayout";
import type { Engineer, OrgNode } from "../types";

function RootNode({ data, selected }: { data: { label: string }; selected?: boolean }) {
  return (
    <div className={`team-node team-root${selected ? " selected" : ""}`}>
      <Handle type="source" position={Position.Bottom} />
      {data.label}
    </div>
  );
}

function DeptNode({ data, selected }: { data: TeamDeptData; selected?: boolean }) {
  return (
    <div className={`team-node team-dept${selected ? " selected" : ""}`}>
      <Handle type="target" position={Position.Top} />
      {data.label}
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

function AgentNode({ data, selected }: { data: TeamAgentData; selected?: boolean }) {
  return (
    <div className={`team-node team-agent${selected ? " selected" : ""}`} aria-selected={selected}>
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
};

function TeamCanvas({
  engineers,
  org,
  selectedId,
  onSelect,
  onEdit,
  onCommit,
}: Omit<Props, "onHire">) {
  const merged = useMemo(() => mergeTeamOrg(org, engineers), [org, engineers]);
  const base = useMemo(() => teamToFlow(org, engineers), [org, engineers]);
  const [nodes, setNodes, onNodesChange] = useNodesState(base.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(base.edges);
  const [picked, setPicked] = useState<{ kind: "node" | "edge"; id: string } | null>(null);
  const draftRef = useRef(merged);
  const { setViewport } = useReactFlow();
  draftRef.current = merged;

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

  const onNodeClick: NodeMouseHandler = (_event, node) => {
    setPicked({ kind: "node", id: node.id });
    if (node.type !== "teamAgent") return;
    const data = node.data as TeamAgentData;
    if (data.engineerId) onSelect(data.engineerId);
  };

  const selectedNode = nodes.find((node) => node.id === picked?.id);
  const selectedEdge = edges.find((edge) => edge.id === picked?.id);
  const animatedEdges = edges.map((edge) => ({
    ...edge,
    animated: picked?.kind === "node" && (edge.source === picked.id || edge.target === picked.id),
  }));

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
    <div className="chart-shell">
      <ReactFlow
        nodes={nodes}
        edges={animatedEdges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onReconnect={onReconnect}
        onNodeClick={onNodeClick}
        onEdgeClick={(_event, edge: Edge) => setPicked({ kind: "edge", id: edge.id })}
        onPaneClick={() => setPicked(null)}
        defaultViewport={{ x: 16, y: 16, zoom: 0.85 }}
        minZoom={0.4}
        maxZoom={1.6}
        proOptions={{ hideAttribution: true }}
        nodesDraggable
        nodesConnectable
        edgesReconnectable
        elementsSelectable
        panOnScroll
        deleteKeyCode={["Backspace", "Delete"]}
      >
        <Background color="rgba(240, 240, 250, 0.18)" />
        <Controls />
        <MiniMap pannable zoomable position="bottom-right" bgColor="#000000" maskColor="rgba(0,0,0,0.55)" nodeColor="#f0f0fa" />
      </ReactFlow>
      {picked ? (
        <aside className="prop-drawer" aria-label="Properties">
          <h2>Properties</h2>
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

export function AiTeam({ engineers, org, selectedId, onSelect, onHire, onEdit, onCommit }: Props) {
  return (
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
            />
          </ReactFlowProvider>
        </div>
      )}
    </div>
  );
}
