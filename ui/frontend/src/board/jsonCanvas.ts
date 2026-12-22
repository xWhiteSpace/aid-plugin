import type { ThreadItem } from "../thread/types";

export type CanvasColor = string;

export type AidMark = {
  item?: string;
  kind?: string;
  type?: string;
  title?: string;
};

export type JsonCanvasNode = {
  id: string;
  type: "text" | "file" | "link" | "group";
  x: number;
  y: number;
  width: number;
  height: number;
  color?: CanvasColor;
  text?: string;
  file?: string;
  subpath?: string;
  url?: string;
  label?: string;
  background?: string;
  backgroundStyle?: string;
  aid?: AidMark;
  [key: string]: unknown;
};

export type JsonCanvasEdge = {
  id: string;
  fromNode: string;
  toNode: string;
  fromSide?: "top" | "right" | "bottom" | "left";
  toSide?: "top" | "right" | "bottom" | "left";
  fromEnd?: "none" | "arrow";
  toEnd?: "none" | "arrow";
  color?: CanvasColor;
  label?: string;
  aid?: AidMark;
  [key: string]: unknown;
};

export type JsonCanvasFile = {
  nodes: JsonCanvasNode[];
  edges: JsonCanvasEdge[];
  name?: string;
  path?: string;
  [key: string]: unknown;
};

export const PRESET_COLORS: Record<string, string> = {
  "1": "#e05d5d",
  "2": "#e08a3c",
  "3": "#d4b44a",
  "4": "#57d38c",
  "5": "#4ec4d4",
  "6": "#b07cff",
};

export const NOTE_COLORS = ["1", "2", "3", "4", "5", "6"] as const;

export function paint(color?: string): string | undefined {
  if (!color) return undefined;
  return PRESET_COLORS[color] || color;
}

export function isNote(node: JsonCanvasNode): boolean {
  if (node.type !== "text") return false;
  if (node.aid?.item) return false;
  return !node.aid?.kind || node.aid.kind === "note";
}

export function itemId(node: JsonCanvasNode): string | null {
  return node.aid?.item || null;
}

export function emptyCanvas(): JsonCanvasFile {
  return { nodes: [], edges: [] };
}

export function newId(prefix: string): string {
  return `${prefix}-${Math.random().toString(16).slice(2, 10)}${Date.now().toString(16).slice(-4)}`;
}

function recordPath(item: ThreadItem): string | null {
  const data = item.data || {};
  for (const key of ["path", "file", "source"]) {
    const value = data[key];
    if (typeof value === "string" && value && !value.startsWith("/") && !value.includes("..")) return value;
  }
  if (item.type === "file") {
    const path = item.id.startsWith("file:") ? item.id.slice(5) : item.title;
    if (path && !path.startsWith("/") && !path.includes("..")) return path;
  }
  return null;
}

export function nodeFromItem(item: ThreadItem, x: number, y: number): JsonCanvasNode {
  const aid: AidMark = { item: item.id, kind: item.type, title: item.title };
  const base = {
    id: newId("n"),
    x: Math.round(x),
    y: Math.round(y),
    width: 260,
    height: 80,
    aid,
  };
  const path = recordPath(item);
  if (path) {
    return { ...base, type: "file", file: path, height: 100 };
  }
  if (item.url) {
    return { ...base, type: "link", url: item.url, height: 100 };
  }
  return { ...base, type: "text", text: `${item.title}\n${item.id}` };
}

export function noteNode(x: number, y: number): JsonCanvasNode {
  return {
    id: newId("note"),
    type: "text",
    x: Math.round(x),
    y: Math.round(y),
    width: 250,
    height: 120,
    text: "",
    color: "4",
    aid: { kind: "note" },
  };
}

export function fileNode(path: string, x: number, y: number): JsonCanvasNode {
  return {
    id: newId("file"),
    type: "file",
    x: Math.round(x),
    y: Math.round(y),
    width: 260,
    height: 80,
    file: path,
  };
}

export function groupNode(x: number, y: number): JsonCanvasNode {
  return {
    id: newId("group"),
    type: "group",
    x: Math.round(x),
    y: Math.round(y),
    width: 400,
    height: 280,
    label: "Group",
  };
}

export function edgeBetween(fromNode: string, toNode: string, from?: JsonCanvasNode, to?: JsonCanvasNode): JsonCanvasEdge {
  const aid: AidMark | undefined =
    from && to && itemId(from) && itemId(to) ? { type: "relates_to" } : undefined;
  return {
    id: newId("e"),
    fromNode,
    toNode,
    toEnd: "arrow",
    aid,
  };
}

export function asCanvas(raw: unknown): JsonCanvasFile {
  const body = raw && typeof raw === "object" ? (raw as JsonCanvasFile) : emptyCanvas();
  return {
    ...body,
    nodes: Array.isArray(body.nodes) ? body.nodes : [],
    edges: Array.isArray(body.edges) ? body.edges : [],
  };
}
