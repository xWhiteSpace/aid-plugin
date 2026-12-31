import { MarkerType, type Edge, type Node } from "@xyflow/react";
import type { EdgeShape } from "../center/chartLocal";
import type { ChatWork, RunEdge, RunNode, RunStatus } from "../types";

export const TOOL_W = 168;
export const TOOL_H = 56;
export const FILE_W = 196;
export const FILE_H = 56;
export const RUN_GAP = 28;

export type StreamToolEvent = {
  name?: string;
  path?: string;
  status?: string;
};

export type RunGraph = {
  callId: string;
  tool: string;
  path: string;
  toolStatus: RunStatus | "";
  nodes: RunNode[];
  edges: RunEdge[];
};

export type MemberBox = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
};

const READ_TOOLS = new Set(["read", "grep", "glob", "ls"]);

export function emptyRunGraph(): RunGraph {
  return { callId: "", tool: "", path: "", toolStatus: "", nodes: [], edges: [] };
}

export function emptyChatWork(partial: Partial<ChatWork> & Pick<ChatWork, "engineerId" | "openPanel">): ChatWork {
  return {
    running: false,
    task: "",
    tool: "",
    path: "",
    callId: "",
    toolStatus: "",
    runStatus: "",
    nodes: [],
    edges: [],
    ...partial,
  };
}

export function chatWorkFromGraph(
  graph: RunGraph,
  base: Pick<ChatWork, "running" | "engineerId" | "task" | "openPanel"> & { runStatus?: ChatWork["runStatus"] },
): ChatWork {
  return {
    running: base.running,
    engineerId: base.engineerId,
    task: base.task,
    tool: graph.tool,
    path: graph.path,
    openPanel: base.openPanel,
    callId: graph.callId,
    toolStatus: graph.toolStatus,
    runStatus: base.runStatus || "",
    nodes: graph.nodes,
    edges: graph.edges,
  };
}

export function normalizeToolStatus(status?: string): RunStatus {
  const value = (status || "").trim().toLowerCase();
  if (value === "error" || value === "failed" || value === "failure") return "error";
  if (value === "done" || value === "completed" || value === "complete" || value === "success" || value === "finished" || value === "ok") {
    return "done";
  }
  return "running";
}

export function isWriteTool(name: string): boolean {
  const tool = name.trim().toLowerCase();
  return tool === "edit" || tool === "write" || tool.includes("edit") || tool.includes("write");
}

export function isReadTool(name: string): boolean {
  return READ_TOOLS.has(name.trim().toLowerCase());
}

export function filePathForTool(name: string, path: string): string {
  const value = path.trim();
  if (!value) return "";
  if (name.trim().toLowerCase() === "shell") {
    if (/\s/.test(value)) return "";
    if (value.includes("/") || /\.[A-Za-z0-9]+$/.test(value)) return value;
    return "";
  }
  return value;
}

export function isRunNodeId(id: string): boolean {
  return id.startsWith("run-tool-") || id.startsWith("run-file-");
}

export function isRunEdgeId(id: string): boolean {
  return id.startsWith("run-spawn-") || id.startsWith("run-read-") || id.startsWith("run-write-");
}

const LIVE_CALL = "c1";

function toolNodeId(callId: string): string {
  return `run-tool-${callId}`;
}

function fileNodeId(): string {
  return `run-file-${LIVE_CALL}`;
}

function lastTool(nodes: RunNode[]): RunNode | undefined {
  for (let index = nodes.length - 1; index >= 0; index -= 1) {
    if (nodes[index].kind === "tool") return nodes[index];
  }
  return undefined;
}

function livePath(current: RunNode | undefined, name: string, path: string): string {
  const incoming = filePathForTool(name, path);
  if (incoming) return incoming;
  if (!path && current && current.tool === name) return current.path;
  return "";
}

function paintLivePair(memberId: string, name: string, path: string, status: RunStatus): RunGraph {
  const callId = LIVE_CALL;
  const toolId = toolNodeId(callId);
  const tool = name || "tool";
  const nodes: RunNode[] = [
    {
      id: toolId,
      kind: "tool",
      label: tool,
      tool,
      path,
      status,
      memberId,
      callId,
    },
  ];
  const edges: RunEdge[] = [
    { id: `run-spawn-${callId}`, source: memberId, target: toolId, kind: "spawn", status, callId },
  ];
  if (path) {
    const fileId = fileNodeId();
    nodes.push({
      id: fileId,
      kind: "file",
      label: path.split("/").pop() || path,
      tool,
      path,
      status,
      memberId,
      callId,
    });
    if (isWriteTool(tool)) {
      edges.push({ id: `run-write-${callId}`, source: toolId, target: fileId, kind: "write", status, callId });
    } else {
      edges.push({ id: `run-read-${callId}`, source: fileId, target: toolId, kind: "read", status, callId });
    }
  }
  return {
    callId,
    tool,
    path,
    toolStatus: status,
    nodes,
    edges,
  };
}

export function applyToolEvent(graph: RunGraph, event: StreamToolEvent, memberId: string): RunGraph {
  const name = (event.name || "").trim() || "tool";
  const path = (event.path || "").trim();
  const status = normalizeToolStatus(event.status);
  return paintLivePair(memberId, name, livePath(lastTool(graph.nodes), name, path), status);
}

export function finishRunGraph(graph: RunGraph, outcome: "done" | "error"): RunGraph {
  const status: RunStatus = outcome === "error" ? "error" : "done";
  return {
    ...graph,
    toolStatus: graph.toolStatus === "running" || !graph.toolStatus ? status : graph.toolStatus === "error" ? "error" : status,
    nodes: graph.nodes.map((node) => (node.status === "running" ? { ...node, status } : node)),
    edges: graph.edges.map((edge) => (edge.status === "running" ? { ...edge, status } : edge)),
  };
}

export function memberNodeId(nodes: Array<{ id: string; data?: unknown }>, engineerId: string): string | null {
  for (const node of nodes) {
    const data = node.data as { engineerId?: string } | undefined;
    if (data?.engineerId && data.engineerId === engineerId) return node.id;
  }
  if (engineerId === "aid") {
    const root = nodes.find((node) => node.id === "org-aid");
    if (root) return root.id;
  }
  return null;
}

export function placeRunNodes(member: MemberBox, runNodes: RunNode[]): Node[] {
  const tools = runNodes.filter((node) => node.kind === "tool");
  const files = runNodes.filter((node) => node.kind === "file");
  const toolX = member.x + member.w + RUN_GAP;
  const fileX = toolX + TOOL_W + RUN_GAP;
  const placed: Node[] = [];
  tools.forEach((node, index) => {
    placed.push({
      id: node.id,
      type: "teamTool",
      position: { x: toolX, y: member.y + index * (TOOL_H + 12) },
      data: node,
      draggable: false,
      connectable: false,
      selectable: true,
      style: { width: TOOL_W, height: TOOL_H },
    });
  });
  files.forEach((node, index) => {
    placed.push({
      id: node.id,
      type: "teamFile",
      position: { x: fileX, y: member.y + index * (FILE_H + 12) },
      data: node,
      draggable: false,
      connectable: false,
      selectable: true,
      style: { width: FILE_W, height: FILE_H },
    });
  });
  return placed;
}

export function runFlowEdges(edges: RunEdge[], memberChartId: string, engineerId: string): Edge[] {
  return edges.map((edge) => ({
    id: edge.id,
    source: edge.source === engineerId ? memberChartId : edge.source,
    target: edge.target === engineerId ? memberChartId : edge.target,
    type: "floating",
    reconnectable: false,
    deletable: false,
    label: edge.kind,
    className: `run-edge run-edge-${edge.kind}${edge.status === "error" ? " run-edge-error" : ""}`,
    data: { kind: edge.kind, status: edge.status, relationship: edge.kind, callId: edge.callId },
  }));
}

export function decorateRunEdges(edges: Edge[], shape: EdgeShape = "bezier"): Edge[] {
  return edges.map((edge) => {
    const data = edge.data as { kind?: string; status?: string } | undefined;
    const kind = data?.kind || "spawn";
    const status = data?.status || "done";
    const running = status === "running";
    const color = status === "error" ? "#f87171" : kind === "write" ? "#fbbf24" : kind === "read" ? "#38bdf8" : "#00e5ff";
    return {
      ...edge,
      type: "floating",
      animated: running,
      reconnectable: false,
      label: kind,
      ariaLabel: `${kind} ${edge.source} to ${edge.target}`,
      style: { stroke: color, strokeWidth: running ? 2 : 1.5 },
      markerEnd: { type: MarkerType.ArrowClosed, color },
      data: { ...(edge.data || {}), relationship: kind, shape },
    };
  });
}

export function runNodeLabel(node: RunNode): string {
  if (node.kind === "file") return node.label || node.path;
  return node.tool || node.label;
}
