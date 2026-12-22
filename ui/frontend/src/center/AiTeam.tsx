import { useEffect, useMemo } from "react";
import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type NodeMouseHandler,
  type NodeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { nodeBox, teamToFlow, type TeamAgentData, type TeamDeptData, type TeamFlowNode } from "../org/teamLayout";
import type { Engineer, OrgNode, VKind } from "../types";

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

function AgentNode({
  data,
  selected,
}: {
  data: TeamAgentData & {
    onEdit?: (id: string) => void;
    onDelete?: (id: string) => void;
  };
  selected?: boolean;
}) {
  const kinds = data.kinds || [];
  return (
    <div className={`team-node team-agent${selected ? " selected" : ""}`} aria-selected={selected}>
      <Handle type="target" position={Position.Top} />
      <div className="team-agent-name">{data.name}</div>
      <div className="team-agent-role">{data.role}</div>
      <div className="team-agent-dept">{data.department}</div>
      <div className="team-kinds">
        {kinds.length
          ? kinds.map((kind: VKind) => (
              <span key={kind} className={`kind-pill kind-${kind}`}>
                {kind}
              </span>
            ))
          : <span className="team-agent-role">No V-model kind</span>}
      </div>
      <div className="team-agent-actions">
        <button
          type="button"
          className="secondary"
          onClick={(event) => {
            event.stopPropagation();
            data.onEdit?.(data.engineerId);
          }}
        >
          Edit
        </button>
        <button
          type="button"
          className="danger"
          disabled={!data.hired}
          title={data.hired ? "Delete hired engineer" : "Plugin agents cannot be deleted"}
          onClick={(event) => {
            event.stopPropagation();
            if (data.hired) data.onDelete?.(data.engineerId);
          }}
        >
          Delete
        </button>
      </div>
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
  onDelete: (engineerId: string) => void;
};

function TeamCanvas({
  engineers,
  org,
  selectedId,
  onSelect,
  onEdit,
  onDelete,
}: Omit<Props, "onHire">) {
  const base = useMemo(() => teamToFlow(org, engineers), [org, engineers]);
  const flowNodes = useMemo(
    () =>
      base.nodes.map((node) => {
        if (node.type !== "teamAgent") {
          return { ...node, selected: false, zIndex: 2 };
        }
        const data = node.data as TeamAgentData;
        return {
          ...node,
          selected: data.engineerId === selectedId,
          zIndex: 2,
          data: { ...data, onEdit, onDelete },
        };
      }),
    [base.nodes, selectedId, onEdit, onDelete],
  );
  const { setViewport } = useReactFlow();

  useEffect(() => {
    const zoom = 0.85;
    const pad = 16;
    function teamBounds(nodes: TeamFlowNode[]) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      for (const node of nodes) {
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
    if (node.type !== "teamAgent") return;
    const data = node.data as TeamAgentData;
    if (data.engineerId) onSelect(data.engineerId);
  };

  const onNodeDoubleClick: NodeMouseHandler = (_event, node) => {
    if (node.type !== "teamAgent") return;
    const data = node.data as TeamAgentData;
    if (data.engineerId) onEdit(data.engineerId);
  };

  return (
    <ReactFlow
      nodes={flowNodes}
      edges={base.edges.map((edge) => ({ ...edge, type: "smoothstep", zIndex: 0 }))}
      nodeTypes={nodeTypes}
      onNodeClick={onNodeClick}
      onNodeDoubleClick={onNodeDoubleClick}
      defaultViewport={{ x: 16, y: 16, zoom: 0.85 }}
      minZoom={0.7}
      maxZoom={1.25}
      proOptions={{ hideAttribution: true }}
      nodesDraggable={false}
      nodesConnectable={false}
      panOnScroll
    >
      <Background color="rgba(240, 240, 250, 0.18)" />
      <Controls />
    </ReactFlow>
  );
}

export function AiTeam({ engineers, org, selectedId, onSelect, onHire, onEdit, onDelete }: Props) {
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

  const selected = engineers.find((row) => row.id === selectedId);

  return (
    <div className="pane-body team-pane">
      <div className="team-toolbar">
        <button type="button" className="primary" onClick={onHire}>
          Hire Engineer
        </button>
        <button type="button" className="secondary" disabled={!selected} onClick={() => selected && onEdit(selected.id)}>
          Edit
        </button>
        <button
          type="button"
          className="danger"
          disabled={!selected || selected.source !== "hired"}
          title={selected && selected.source !== "hired" ? "Plugin agents cannot be deleted" : "Delete hired engineer"}
          onClick={() => selected && selected.source === "hired" && onDelete(selected.id)}
        >
          Delete
        </button>
      </div>
      <div className="chart">
        <ReactFlowProvider>
          <TeamCanvas
            engineers={engineers}
            org={org}
            selectedId={selectedId}
            onSelect={onSelect}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        </ReactFlowProvider>
      </div>
    </div>
  );
}
