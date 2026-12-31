import type { Edge, Node, Viewport } from "@xyflow/react";

export type FlowPoint = { x: number; y: number };

export type ChartFlow = {
  getViewport: () => Viewport;
  setViewport: (viewport: Viewport, options?: { duration?: number }) => Promise<unknown> | void;
  getNode: (id: string) => Node | undefined;
  getEdge: (id: string) => Edge | undefined;
  getInternalNode: (id: string) =>
    | {
        internals: { positionAbsolute: FlowPoint };
        measured?: { width?: number; height?: number };
        width?: number;
        height?: number;
        style?: Node["style"];
        position: FlowPoint;
      }
    | undefined;
  getNodesBounds: (nodes: string[]) => { x: number; y: number; width: number; height: number };
};

export function viewportForCenter(opts: {
  paneWidth: number;
  paneHeight: number;
  insetRight: number;
  insetBottom?: number;
  point: FlowPoint;
  zoom: number;
}): Viewport {
  const visibleWidth = Math.max(1, opts.paneWidth - opts.insetRight);
  const visibleHeight = Math.max(1, opts.paneHeight - (opts.insetBottom || 0));
  return {
    x: visibleWidth / 2 - opts.point.x * opts.zoom,
    y: visibleHeight / 2 - opts.point.y * opts.zoom,
    zoom: opts.zoom,
  };
}

export function boundsCenter(bounds: { x: number; y: number; width: number; height: number }): FlowPoint {
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
}

function sizeOf(node: {
  measured?: { width?: number; height?: number };
  width?: number;
  height?: number;
  style?: Node["style"];
}): { w: number; h: number } {
  const styleW = typeof node.style?.width === "number" ? node.style.width : 0;
  const styleH = typeof node.style?.height === "number" ? node.style.height : 0;
  return {
    w: node.measured?.width || node.width || styleW || 160,
    h: node.measured?.height || node.height || styleH || 56,
  };
}

export function nodeCenter(flow: ChartFlow, id: string): FlowPoint | null {
  const internal = flow.getInternalNode(id);
  const node = internal ?? flow.getNode(id);
  if (!node) return null;
  const pos = internal?.internals.positionAbsolute ?? node.position;
  const size = sizeOf(node);
  return { x: pos.x + size.w / 2, y: pos.y + size.h / 2 };
}

export function edgeCenter(flow: ChartFlow, id: string): FlowPoint | null {
  const edge = flow.getEdge(id);
  if (!edge) return null;
  const bounds = flow.getNodesBounds([edge.source, edge.target]);
  if (bounds.width || bounds.height) return boundsCenter(bounds);
  const source = nodeCenter(flow, edge.source);
  const target = nodeCenter(flow, edge.target);
  if (source && target) return { x: (source.x + target.x) / 2, y: (source.y + target.y) / 2 };
  return source ?? target;
}

function visibleWidth(node: Element | null): number {
  if (!(node instanceof HTMLElement)) return 0;
  if (node.closest("[hidden], [aria-hidden='true']")) return 0;
  const style = window.getComputedStyle(node);
  if (style.display === "none" || style.visibility === "hidden") return 0;
  const rect = node.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 ? node.offsetWidth : 0;
}

export function drawerInset(shell: ParentNode | null): number {
  const local = shell?.querySelector(".prop-drawer, .side-drawer") ?? null;
  const chat = document.querySelector(".chat-drawer");
  return Math.max(visibleWidth(local), visibleWidth(chat));
}

export function dialogueInset(shell: HTMLElement | null): number {
  const dialogue = document.querySelector(".rpg-dialogue");
  const pane = shell?.querySelector(".react-flow");
  if (!(dialogue instanceof HTMLElement) || !(pane instanceof HTMLElement)) return 0;
  if (dialogue.classList.contains("is-hidden") || dialogue.getAttribute("aria-hidden") === "true") return 0;
  const overlap = pane.getBoundingClientRect().bottom - dialogue.getBoundingClientRect().top;
  return overlap > 0 ? overlap : 0;
}

export function centerInView(flow: ChartFlow, shell: HTMLElement | null, point: FlowPoint): void {
  const pane = shell?.querySelector(".react-flow");
  if (!(pane instanceof HTMLElement)) return;
  const next = viewportForCenter({
    paneWidth: pane.clientWidth,
    paneHeight: pane.clientHeight,
    insetRight: drawerInset(shell),
    insetBottom: dialogueInset(shell),
    point,
    zoom: flow.getViewport().zoom,
  });
  void flow.setViewport(next, { duration: 220 });
}

export function centerSelection(
  flow: ChartFlow,
  shell: HTMLElement | null,
  selection: { kind: "node" | "edge"; id: string },
): void {
  const point = selection.kind === "node" ? nodeCenter(flow, selection.id) : edgeCenter(flow, selection.id);
  if (point) centerInView(flow, shell, point);
}
