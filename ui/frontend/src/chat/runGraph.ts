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

function toolNodeId(callId: string): string {
  return `run-tool-${callId}`;
}

function fileNodeId(path: string): string {
  return `run-file-${encodeURIComponent(path)}`;
}

function lastTool(nodes: RunNode[]): RunNode | undefined {
  for (let index = nodes.length - 1; index >= 0; index -= 1) {
    if (nodes[index].kind === "tool") return nodes[index];
  }
  return undefined;
}

function toolNamed(nodes: RunNode[], name: string): RunNode | undefined {
  for (let index = nodes.length - 1; index >= 0; index -= 1) {
    if (nodes[index].kind === "tool" && nodes[index].tool === name) return nodes[index];
  }
  return undefined;
}

function fileEdgeId(kind: "read" | "write", callId: string, path: string, edges: RunEdge[]): string {
  const base = `run-${kind}-${callId}`;
  const fileId = fileNodeId(path);
  const existing = edges.find((edge) => edge.id === base);
  if (!existing) return base;
  if (kind === "read" && existing.source === fileId) return base;
  if (kind === "write" && existing.target === fileId) return base;
  return `${base}-${encodeURIComponent(path)}`;
}

function markCall(graph: RunGraph, callId: string, status: RunStatus): RunGraph {
  return {
    ...graph,
    toolStatus: graph.callId === callId ? status : graph.toolStatus,
    nodes: graph.nodes.map((node) => (node.callId === callId && node.status === "running" ? { ...node, status } : node)),
    edges: graph.edges.map((edge) => (edge.callId === callId && edge.status === "running" ? { ...edge, status } : edge)),
  };
}

function finishOpenCalls(graph: RunGraph, status: RunStatus): RunGraph {
  const open = new Set(graph.nodes.filter((node) => node.status === "running").map((node) => node.callId));
  let next = graph;
  for (const callId of open) next = markCall(next, callId, status);
  return next;
}

function spawnCall(graph: RunGraph, memberId: string, name: string, path: string, status: RunStatus): RunGraph {
  const callId = `c${graph.nodes.filter((node) => node.kind === "tool").length + 1}`;
  const toolId = toolNodeId(callId);
  const filePath = filePathForTool(name, path);
  const nodes: RunNode[] = [
    ...graph.nodes,
    {
      id: toolId,
      kind: "tool",
      label: name || "tool",
      tool: name || "tool",
      path: filePath,
      status,
      memberId,
      callId,
    },
  ];
  const edges: RunEdge[] = [
    ...graph.edges,
    { id: `run-spawn-${callId}`, source: memberId, target: toolId, kind: "spawn", status, callId },
  ];
  if (filePath) {
    const fileId = fileNodeId(filePath);
    if (!nodes.some((node) => node.id === fileId)) {
      nodes.push({
        id: fileId,
        kind: "file",
        label: filePath.split("/").pop() || filePath,
        tool: name || "tool",
        path: filePath,
        status,
        memberId,
        callId,
      });
    } else {
      for (let index = 0; index < nodes.length; index += 1) {
        if (nodes[index].id !== fileId) continue;
        nodes[index] = { ...nodes[index], status, tool: name || nodes[index].tool, callId };
      }
    }
    if (isWriteTool(name)) {
      edges.push({ id: fileEdgeId("write", callId, filePath, edges), source: toolId, target: fileId, kind: "write", status, callId });
    } else {
      edges.push({ id: fileEdgeId("read", callId, filePath, edges), source: fileId, target: toolId, kind: "read", status, callId });
    }
  }
  return {
    callId,
    tool: name || "tool",
    path: filePath,
    toolStatus: status,
    nodes,
    edges,
  };
}

function closeOtherTools(graph: RunGraph, keepCallId: string): RunGraph {
  let next = graph;
  for (const node of graph.nodes) {
    if (node.kind === "tool" && node.callId !== keepCallId && node.status === "running") {
      next = markCall(next, node.callId, "done");
    }
  }
  return next;
}

function updateToolCall(
  graph: RunGraph,
  current: RunNode,
  memberId: string,
  name: string,
  path: string,
  status: RunStatus,
): RunGraph {
  const nextPath = filePathForTool(name, path) || current.path;
  let next: RunGraph = {
    ...graph,
    callId: current.callId,
    tool: name,
    path: nextPath,
    toolStatus: status,
    nodes: graph.nodes.map((node) => {
      if (node.id === current.id) return { ...node, status, path: nextPath, tool: name };
      if (node.callId !== current.callId) return node;
      if (node.kind === "file" && nextPath && node.path !== nextPath && node.status === "running") {
        return { ...node, status: status === "running" ? "done" : status };
      }
      if (node.kind === "file" && (!nextPath || node.path === nextPath)) {
        return { ...node, status, tool: name };
      }
      return node;
    }),
    edges: graph.edges.map((edge) => {
      if (edge.callId !== current.callId) return edge;
      if (edge.kind === "spawn") return { ...edge, status };
      const fileId = nextPath ? fileNodeId(nextPath) : "";
      const touches = edge.source === fileId || edge.target === fileId;
      if (!nextPath || touches) return { ...edge, status };
      if (edge.status === "running") return { ...edge, status: status === "running" ? "done" : status };
      return edge;
    }),
  };
  if (nextPath) next = attachFile(next, current.callId, memberId, name, nextPath, status);
  return next;
}

export function applyToolEvent(graph: RunGraph, event: StreamToolEvent, memberId: string): RunGraph {
  const name = (event.name || "").trim() || "tool";
  const path = (event.path || "").trim();
  const status = normalizeToolStatus(event.status);
  const current = lastTool(graph.nodes);
  const incomingPath = filePathForTool(name, path);
  const sameTool = Boolean(current && current.tool === name);
  const sameCall = Boolean(
    current &&
      sameTool &&
      (current.status === "running" || status !== "running") &&
      (current.path === incomingPath || !incomingPath || !current.path),
  );
  if (sameCall && current) {
    return updateToolCall(graph, current, memberId, name, path, status);
  }
  const existing = toolNamed(graph.nodes, name);
  if (existing) {
    return updateToolCall(closeOtherTools(graph, existing.callId), existing, memberId, name, path, status);
  }
  const closed = current && current.status === "running" ? markCall(graph, current.callId, "done") : graph;
  return spawnCall(closed, memberId, name, path, status);
}

function attachFile(graph: RunGraph, callId: string, memberId: string, name: string, path: string, status: RunStatus): RunGraph {
  const toolId = toolNodeId(callId);
  const fileId = fileNodeId(path);
  const nodes = graph.nodes.some((node) => node.id === fileId)
    ? graph.nodes.map((node) => (node.id === fileId ? { ...node, status, tool: name, callId } : node))
    : [
        ...graph.nodes,
        {
          id: fileId,
          kind: "file" as const,
          label: path.split("/").pop() || path,
          tool: name,
          path,
          status,
          memberId,
          callId,
        },
      ];
  const kind = isWriteTool(name) ? "write" : "read";
  const edge: RunEdge = kind === "write"
    ? { id: fileEdgeId(kind, callId, path, graph.edges), source: toolId, target: fileId, kind, status, callId }
    : { id: fileEdgeId(kind, callId, path, graph.edges), source: fileId, target: toolId, kind, status, callId };
  return { ...graph, path, nodes, edges: [...graph.edges.filter((item) => item.id !== edge.id), edge] };
}

export function finishRunGraph(graph: RunGraph, outcome: "done" | "error"): RunGraph {
  const status: RunStatus = outcome === "error" ? "error" : "done";
  const closed = finishOpenCalls(graph, status);
  return {
    ...closed,
    toolStatus: closed.toolStatus === "running" || !closed.toolStatus ? status : closed.toolStatus === "error" ? "error" : status,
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
