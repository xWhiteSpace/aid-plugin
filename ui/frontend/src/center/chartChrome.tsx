import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  MiniMap,
  Panel,
  ViewportPortal,
  useReactFlow,
  useViewport,
  type Edge,
  type Node,
} from "@xyflow/react";
import { toPng } from "html-to-image";
import { firstCardMatch, matchCards, type SearchableCard } from "./chartSearch";
import type { ChartStroke, EdgeShape } from "./chartLocal";
import { ChartFreehand } from "./chartFreehand";
import type { HelperLines } from "./chartHelperLines";

export const SHARED_FLOW = {
  panOnScroll: true,
  zoomOnPinch: true,
  zoomOnScroll: false,
  selectionOnDrag: true,
  panOnDrag: [1] as number[],
  panActivationKeyCode: "Space",
  multiSelectionKeyCode: "Shift",
  nodesFocusable: true,
  edgesFocusable: true,
  onlyRenderVisibleElements: true,
  snapGrid: [16, 16] as [number, number],
  connectionRadius: 40,
  minZoom: 0.25,
  maxZoom: 1.6,
  connectionLineStyle: { stroke: "rgba(168, 206, 255, 0.62)", strokeWidth: 1 },
  deleteKeyCode: ["Backspace", "Delete"] as string[],
  proOptions: { hideAttribution: true },
};

const SHORTCUTS = [
  ["Find", "Ctrl/Cmd+F"],
  ["Select all", "Ctrl/Cmd+A"],
  ["Undo", "Ctrl/Cmd+Z"],
  ["Redo", "Ctrl/Cmd+Shift+Z"],
  ["Copy", "Ctrl/Cmd+C"],
  ["Paste", "Ctrl/Cmd+V"],
  ["Duplicate", "Ctrl/Cmd+D"],
  ["Fit selection", "Shift+1"],
  ["Shortcuts", "?"],
  ["Clear / close", "Escape"],
  ["Pan", "Space or middle drag"],
  ["Add to selection", "Shift+click"],
];

type MenuState = {
  x: number;
  y: number;
  kind: "node" | "edge" | "pane";
  id?: string;
} | null;

export type ChartChromeProps = {
  chartId: string;
  nodes: Array<Node & SearchableCard>;
  edges: Edge[];
  interactive: boolean;
  minimap: boolean;
  snap: boolean;
  edgeShape: EdgeShape;
  shortcutsOpen: boolean;
  draw: boolean;
  erase: boolean;
  strokes: ChartStroke[];
  helperLines: HelperLines | null;
  canEditEdges: boolean;
  onMinimap: (next: boolean) => void;
  onSnap: (next: boolean) => void;
  onEdgeShape: (next: EdgeShape) => void;
  onShortcuts: (next: boolean) => void;
  onDraw: (next: boolean) => void;
  onErase: (next: boolean) => void;
  onStrokes: (strokes: ChartStroke[]) => void;
  onTidy: () => void;
  onFitSelection: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onFindJump: (id: string) => void;
  onToggleCollapse?: (id: string) => void;
  collapsed?: string[];
  onDeleteEdge?: (id: string) => void;
  onTag?: (label: string) => void;
  onEdit?: (id: string) => void;
  picked: { kind: "node" | "edge"; id: string } | null;
  menu: MenuState;
  onMenu: (menu: MenuState) => void;
};

function ZoomReadout() {
  const { zoom } = useViewport();
  return <span className="chart-zoom-readout">{Math.round(zoom * 100)}%</span>;
}

export function ChartChrome({
  chartId,
  nodes,
  edges: _edges,
  interactive,
  minimap,
  snap,
  edgeShape,
  shortcutsOpen,
  draw,
  erase,
  strokes,
  helperLines,
  canEditEdges,
  onMinimap,
  onSnap,
  onEdgeShape,
  onShortcuts,
  onDraw,
  onErase,
  onStrokes,
  onTidy,
  onFitSelection,
  onUndo,
  onRedo,
  onFindJump,
  onToggleCollapse,
  collapsed = [],
  onDeleteEdge,
  onTag,
  onEdit,
  picked: _picked,
  menu,
  onMenu,
}: ChartChromeProps) {
  const flow = useReactFlow();
  const [query, setQuery] = useState("");
  const matches = useMemo(() => matchCards(nodes, query), [nodes, query]);
  useEffect(() => {
    if (!menu && !shortcutsOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      onMenu(null);
      onShortcuts(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menu, shortcutsOpen, onMenu, onShortcuts]);

  function jump(event?: FormEvent) {
    event?.preventDefault();
    const hit = firstCardMatch(nodes, query);
    if (!hit) return;
    onFindJump(hit.id);
    void flow.fitView({ nodes: [{ id: hit.id }], padding: 0.4, duration: 220 });
  }

  async function exportPng() {
    const pane = document.querySelector(`[data-chart-id="${chartId}"] .react-flow`) as HTMLElement | null;
    if (!pane) return;
    const url = await toPng(pane, { cacheBust: true, backgroundColor: "#0c2240" });
    const link = document.createElement("a");
    link.href = url;
    link.download = `${chartId}.png`;
    link.click();
  }

  return (
    <>
      <Panel position="top-left" className="chart-chrome-panel">
        <form className="chart-find" onSubmit={jump}>
          <label htmlFor={`${chartId}-find`}>Find card</label>
          <input
            id={`${chartId}-find`}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Name"
            autoComplete="off"
          />
          <button type="submit">Jump</button>
        </form>
        {query && matches.length ? (
          <ul className="chart-find-hits">
            {matches.slice(0, 6).map((hit) => (
              <li key={hit.id}>
                <button
                  type="button"
                  onClick={() => {
                    onFindJump(hit.id);
                    void flow.fitView({ nodes: [{ id: hit.id }], padding: 0.4, duration: 220 });
                  }}
                >
                  {String(hit.data?.label || hit.data?.name || hit.id)}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="chart-chrome-row">
          <ZoomReadout />
          <button type="button" onClick={() => onFitSelection()}>
            Fit selection
          </button>
          <button type="button" onClick={() => onTidy()} disabled={!interactive}>
            Tidy
          </button>
          <button type="button" onClick={() => onUndo()} disabled={!interactive}>
            Undo
          </button>
          <button type="button" onClick={() => onRedo()} disabled={!interactive}>
            Redo
          </button>
          <button type="button" aria-pressed={snap} onClick={() => onSnap(!snap)}>
            Snap
          </button>
          <label className="chart-shape">
            Lines
            <select value={edgeShape} onChange={(event) => onEdgeShape(event.target.value as EdgeShape)}>
              <option value="bezier">Bezier</option>
              <option value="step">Step</option>
              <option value="straight">Straight</option>
            </select>
          </label>
          <button type="button" aria-pressed={minimap} onClick={() => onMinimap(!minimap)}>
            Minimap
          </button>
          <button type="button" aria-pressed={draw} onClick={() => { onDraw(!draw); onErase(false); }}>
            Draw
          </button>
          <button type="button" aria-pressed={erase} onClick={() => { onErase(!erase); onDraw(false); }}>
            Eraser
          </button>
          <button type="button" onClick={() => void exportPng()}>
            PNG
          </button>
          <button type="button" aria-pressed={shortcutsOpen} onClick={() => onShortcuts(!shortcutsOpen)}>
            Shortcuts
          </button>
        </div>
      </Panel>
      {minimap ? (
        <MiniMap pannable zoomable position="bottom-right" bgColor="#0c2240" maskColor="rgba(6, 16, 32, 0.55)" nodeColor="#9ec4ff" />
      ) : null}
      {shortcutsOpen ? (
        <Panel position="bottom-left" className="chart-shortcuts" role="dialog" aria-label="Chart shortcuts">
          <ul>
            {SHORTCUTS.map(([name, keys]) => (
              <li key={name}>
                <span>{name}</span>
                <kbd>{keys}</kbd>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
      {helperLines ? (
        <ViewportPortal>
          <svg className="chart-helper-lines">
            {helperLines.vertical.map((x) => (
              <line key={`v-${x}`} x1={x} x2={x} y1={-4000} y2={4000} />
            ))}
            {helperLines.horizontal.map((y) => (
              <line key={`h-${y}`} x1={-4000} x2={4000} y1={y} y2={y} />
            ))}
          </svg>
        </ViewportPortal>
      ) : null}
      <ChartFreehand active={draw || erase} erase={erase} strokes={strokes} onChange={onStrokes} />
      {menu ? (
        <div className="chart-context" style={{ left: menu.x, top: menu.y }} role="menu">
          {menu.kind === "node" && menu.id ? (
            <>
              <button
                type="button"
                onClick={() => {
                  const node = nodes.find((item) => item.id === menu.id);
                  const label = String(node?.data?.label || node?.data?.name || menu.id);
                  onTag?.(label);
                  onMenu(null);
                }}
              >
                Tag
              </button>
              <button
                type="button"
                onClick={() => {
                  void flow.fitView({ nodes: [{ id: menu.id as string }], padding: 0.4, duration: 220 });
                  onMenu(null);
                }}
              >
                Fit
              </button>
              {onEdit ? (
                <button
                  type="button"
                  onClick={() => {
                    onEdit(menu.id as string);
                    onMenu(null);
                  }}
                >
                  Edit
                </button>
              ) : null}
              {onToggleCollapse ? (
                <button
                  type="button"
                  onClick={() => {
                    onToggleCollapse(menu.id as string);
                    onMenu(null);
                  }}
                >
                  {collapsed.includes(menu.id) ? "Expand" : "Collapse"}
                </button>
              ) : null}
            </>
          ) : null}
          {menu.kind === "edge" && menu.id ? (
            <>
              <button
                type="button"
                onClick={() => {
                  void flow.fitView({ padding: 0.2 });
                  onMenu(null);
                }}
              >
                Fit view
              </button>
              {canEditEdges ? (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteEdge?.(menu.id as string);
                    onMenu(null);
                  }}
                >
                  Delete line
                </button>
              ) : null}
            </>
          ) : null}
          {menu.kind === "pane" ? (
            <button
              type="button"
              onClick={() => {
                void flow.fitView({ padding: 0.2 });
                onMenu(null);
              }}
            >
              Fit view
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

