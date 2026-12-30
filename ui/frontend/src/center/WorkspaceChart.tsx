import { useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  applyNodeChanges,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Edge,
  type Node,
  type NodeChange,
  type NodeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { WorkspaceGraph, WorkspaceNode } from "../types";
import { floatingEdgeTypes } from "./floatingEdge";
import { NodePorts } from "./nodePorts";

type GraphNodeData = {
  label: string;
  detail?: string;
  nodeType: string;
};

type GraphFlowNode = Node<GraphNodeData, "workspace">;

function WorkspaceNodeView({ data, selected }: { data: GraphNodeData; selected?: boolean }) {
  return (
    <div className={`org-node workspace-node type-${data.nodeType}${selected ? " selected" : ""}`}>
      <NodePorts />
      <span className="kind-pill">{data.nodeType}</span>
      <strong>{data.label}</strong>
      {data.detail && data.detail !== data.label ? <div className="org-meta">{data.detail}</div> : null}
    </div>
  );
}

const nodeTypes = { workspace: WorkspaceNodeView } satisfies NodeTypes;

function toFlow(graph: WorkspaceGraph): { nodes: GraphFlowNode[]; edges: Edge[] } {
  const nodes = graph.nodes.map((node, index) => ({
    id: node.id,
    type: "workspace" as const,
    deletable: false,
    position: {
      x: typeof node.x === "number" ? node.x : 48 + (index % 3) * 220,
      y: typeof node.y === "number" ? node.y : 48 + Math.floor(index / 3) * 110,
    },
    data: { label: node.label, detail: node.detail, nodeType: node.type },
  }));
  const edges = graph.edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    type: "floating",
    label: edge.label,
    style: { stroke: "#0a5ea8", strokeWidth: 1.5 },
  }));
  return { nodes, edges };
}

function ChartCanvas({
  rfNodes,
  rfEdges,
  onNodesChange,
  onNodeDragStop,
  fitKey,
}: {
  rfNodes: GraphFlowNode[];
  rfEdges: Edge[];
  onNodesChange: (changes: NodeChange<GraphFlowNode>[]) => void;
  onNodeDragStop: () => void;
  fitKey: string;
}) {
  const { fitView } = useReactFlow();

  useEffect(() => {
    if (!rfNodes.length) return;
    const frame = window.requestAnimationFrame(() => {
      void fitView({ padding: 0.16, minZoom: 0.35, maxZoom: 1 });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [fitKey, fitView, rfNodes.length]);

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
      fitView
      fitViewOptions={{ padding: 0.16, minZoom: 0.35, maxZoom: 1 }}
      minZoom={0.35}
      maxZoom={2}
      nodesDraggable
      nodesConnectable={false}
      edgesReconnectable={false}
      edgesFocusable
      elementsSelectable
      panOnScroll
      deleteKeyCode={null}
      proOptions={{ hideAttribution: true }}
      aria-label="Development workspace chart"
    >
      <Background variant={BackgroundVariant.Dots} gap={22} size={1.4} color="#b5b5b5" />
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}

type Props = {
  graph: WorkspaceGraph;
  saving?: boolean;
  onMove: (nodes: WorkspaceNode[]) => Promise<void>;
};

export function WorkspaceChart({ graph, saving, onMove }: Props) {
  const [rfNodes, setRfNodes] = useNodesState<GraphFlowNode>([]);
  const [rfEdges, setRfEdges] = useEdgesState<Edge>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const positions = useRef(new Map<string, { x: number; y: number }>());
  const graphRef = useRef(graph);
  const onMoveRef = useRef(onMove);
  const saveTimer = useRef<number | null>(null);
  graphRef.current = graph;
  onMoveRef.current = onMove;

  const structureKey = useMemo(
    () =>
      [
        graph.view,
        graph.nodes.map((node) => `${node.id}:${node.type}:${node.label}`).join("|"),
        graph.edges.map((edge) => edge.id).join("|"),
      ].join("::"),
    [graph],
  );

  useEffect(() => {
    const flow = toFlow(graph);
    const next = new Map<string, { x: number; y: number }>();
    const merged = flow.nodes.map((node) => {
      const remembered = positions.current.get(node.id);
      const position = remembered ?? node.position;
      next.set(node.id, position);
      return { ...node, position };
    });
    positions.current = next;
    setRfNodes(merged);
    setRfEdges(flow.edges);
  }, [structureKey, graph, setRfEdges, setRfNodes]);

  function onNodesChange(changes: NodeChange<GraphFlowNode>[]) {
    setRfNodes((current) => applyNodeChanges(changes, current));
    for (const change of changes) {
      if (change.type === "position" && change.position) positions.current.set(change.id, change.position);
    }
  }

  function queueSave() {
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null;
      const next = graphRef.current.nodes.map((node) => {
        const pos = positions.current.get(node.id);
        return pos ? { ...node, x: pos.x, y: pos.y } : node;
      });
      void onMoveRef.current(next).then(
        () => setNotice(null),
        (err: unknown) => setNotice(err instanceof Error ? err.message : "Could not save node positions"),
      );
    }, 350);
  }

  return (
    <div className="pane-body hierarchy-pane">
      <div className="chart-panel">
        <span className="chart-hint">
          Tell A.I.D in chat to add ideas, harnesses, or product parts. Drag a node to place it. Moves autosave.
        </span>
        {saving ? <span className="chart-hint">Saving…</span> : null}
        {notice ? (
          <span className="chart-alert" role="alert">
            {notice}
          </span>
        ) : null}
        {!graph.nodes.length ? (
          <span className="chart-hint">This graph is empty. Describe the idea, test, or product in chat.</span>
        ) : null}
      </div>
      <div className="chart">
        <ReactFlowProvider>
          <ChartCanvas
            rfNodes={rfNodes}
            rfEdges={rfEdges}
            onNodesChange={onNodesChange}
            onNodeDragStop={queueSave}
            fitKey={structureKey}
          />
        </ReactFlowProvider>
      </div>
    </div>
  );
}
