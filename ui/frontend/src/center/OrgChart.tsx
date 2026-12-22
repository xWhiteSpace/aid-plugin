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
import { orgToFlow, type FlowOrgNode } from "../org/layout";
import type { Issue, OrgNode, VKind } from "../types";

function DeptNode({ data, selected }: { data: FlowOrgNode["data"]; selected?: boolean }) {
  return (
    <div className={`org-node department${selected ? " selected" : ""}`}>
      <Handle type="target" position={Position.Left} />
      {data.label}
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

function RoleNode({ data, selected }: { data: FlowOrgNode["data"]; selected?: boolean }) {
  return (
    <div className={`org-node role${selected ? " selected" : ""}`}>
      <Handle type="target" position={Position.Left} />
      <strong>{data.label}</strong>
      <div>{data.engineerId}</div>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

function DeliverableNode({ data, selected }: { data: FlowOrgNode["data"]; selected?: boolean }) {
  const kind = data.kind as VKind | undefined;
  return (
    <div className={`org-node deliverable${kind ? ` kind-${kind}` : ""}${selected ? " selected" : ""}`}>
      <Handle type="target" position={Position.Left} />
      {kind ? <span className="kind-pill">{kind}</span> : null}
      <div>
        {data.issueNumber ? `#${data.issueNumber} ` : ""}
        {data.label}
      </div>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

const nodeTypes = {
  department: DeptNode,
  role: RoleNode,
  deliverable: DeliverableNode,
} satisfies NodeTypes;

type Props = {
  nodes: OrgNode[];
  issues: Issue[];
  selectedId?: string | null;
  onSelect: (id: string) => void;
  onAttach: (issue: Issue, parentId: string) => void;
  saving?: boolean;
};

function ChartCanvas({
  nodes,
  selectedId,
  onSelect,
}: {
  nodes: OrgNode[];
  selectedId?: string | null;
  onSelect: (id: string) => void;
}) {
  const flow = useMemo(() => orgToFlow(nodes), [nodes]);
  const { fitView } = useReactFlow();

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      void fitView({ padding: 0.12, maxZoom: 1 });
    });
    const onResize = () => {
      void fitView({ padding: 0.12, maxZoom: 1 });
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", onResize);
    };
  }, [fitView, flow.nodes, flow.edges]);

  const onNodeClick: NodeMouseHandler = (_e, node) => {
    onSelect(node.id);
  };

  return (
    <ReactFlow
      nodes={flow.nodes.map((n) => ({ ...n, selected: n.id === selectedId }))}
      edges={flow.edges}
      nodeTypes={nodeTypes}
      onNodeClick={onNodeClick}
      fitView
      fitViewOptions={{ padding: 0.12, maxZoom: 1 }}
      minZoom={0.2}
      maxZoom={1.5}
      proOptions={{ hideAttribution: true }}
    >
      <Background />
      <Controls />
    </ReactFlow>
  );
}

export function OrgChart({ nodes, issues, selectedId, onSelect, onAttach, saving }: Props) {
  const selected = nodes.find((n) => n.id === selectedId);

  if (!nodes.length) {
    return <p className="pane-empty">Hire an engineer or load GitHub issues.</p>;
  }

  return (
    <div className="pane-body" style={{ display: "flex", flexDirection: "column", minHeight: 0, flex: 1 }}>
      <div className="chart">
        <ReactFlowProvider>
          <ChartCanvas nodes={nodes} selectedId={selectedId} onSelect={onSelect} />
        </ReactFlowProvider>
      </div>
      <div className="composer-row" style={{ marginTop: 12 }}>
        <label htmlFor="attach-issue">Attach deliverable to selected role</label>
        <select
          id="attach-issue"
          disabled={!selected || selected.type !== "role" || saving}
          defaultValue=""
          onChange={(e) => {
            const num = Number(e.target.value);
            const issue = issues.find((i) => i.number === num);
            if (issue && selected) onAttach(issue, selected.id);
            e.target.value = "";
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
