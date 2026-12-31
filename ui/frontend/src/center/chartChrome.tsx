import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  MiniMap,
  Panel,
  ViewportPortal,
  useReactFlow,
  type Edge,
  type Node,
} from "@xyflow/react";
import { toPng } from "html-to-image";
import { icons } from "../icons";
import { firstCardMatch, matchCards, type SearchableCard } from "./chartSearch";
import type { ChartStroke, EdgeShape } from "./chartLocal";
import { ChartFreehand } from "./chartFreehand";
import type { HelperLines } from "./chartHelperLines";

export const SHARED_FLOW = {
  panOnScroll: false,
  zoomOnPinch: true,
  zoomOnScroll: true,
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

const EDGE_SHAPES: Array<[EdgeShape, string]> = [
  ["bezier", "Bezier lines"],
  ["step", "Step lines"],
  ["straight", "Straight lines"],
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

function ToolButton({
  label,
  pressed,
  disabled,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="chart-tool"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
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
  const [findOpen, setFindOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const findRef = useRef<HTMLInputElement | null>(null);
  const matches = useMemo(() => matchCards(nodes, query), [nodes, query]);

  useEffect(() => {
    const onFind = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (id && id !== chartId) return;
      setFindOpen(true);
      setMoreOpen(false);
    };
    window.addEventListener("aid-chart-find", onFind);
    return () => window.removeEventListener("aid-chart-find", onFind);
  }, [chartId]);

  useEffect(() => {
    if (!findOpen) return;
    findRef.current?.focus();
  }, [findOpen]);

  useEffect(() => {
    if (!shortcutsOpen) return;
    setFindOpen(false);
    setMoreOpen(false);
  }, [shortcutsOpen]);

  useEffect(() => {
    if (!menu && !shortcutsOpen && !findOpen && !moreOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (findOpen || moreOpen || shortcutsOpen) event.stopImmediatePropagation();
      onMenu(null);
      onShortcuts(false);
      setFindOpen(false);
      setQuery("");
      setMoreOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [menu, shortcutsOpen, findOpen, moreOpen, onMenu, onShortcuts]);

  useEffect(() => {
    if (!moreOpen) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".chart-tools") || target.closest(".chart-more-menu")) return;
      setMoreOpen(false);
    };
    window.addEventListener("pointerdown", onPointer);
    return () => window.removeEventListener("pointerdown", onPointer);
  }, [moreOpen]);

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
      <Panel position="top-left" className="chart-tools-panel">
        <div className="chart-tools" role="toolbar" aria-label="Chart tools">
          <ToolButton
            label="Find card"
            pressed={findOpen}
            onClick={() => {
              setFindOpen((open) => !open);
              setMoreOpen(false);
              onShortcuts(false);
            }}
          >
            {icons.find}
          </ToolButton>
          <ToolButton label="Undo" disabled={!interactive} onClick={() => onUndo()}>
            {icons.undo}
          </ToolButton>
          <ToolButton label="Redo" disabled={!interactive} onClick={() => onRedo()}>
            {icons.redo}
          </ToolButton>
          <ToolButton label="Tidy layout" disabled={!interactive} onClick={() => onTidy()}>
            {icons.tidy}
          </ToolButton>
          <ToolButton label="Fit selection" onClick={() => onFitSelection()}>
            {icons.fitSelection}
          </ToolButton>
          <ToolButton label="Snap to grid" pressed={snap} onClick={() => onSnap(!snap)}>
            {icons.snap}
          </ToolButton>
          <ToolButton label="Minimap" pressed={minimap} onClick={() => onMinimap(!minimap)}>
            {icons.minimap}
          </ToolButton>
          <ToolButton
            label="More chart tools"
            pressed={moreOpen || draw || erase}
            onClick={() => {
              setMoreOpen((open) => !open);
              setFindOpen(false);
              onShortcuts(false);
            }}
          >
            {icons.more}
          </ToolButton>
        </div>
        {findOpen ? (
          <form className="chart-find-pop" onSubmit={jump}>
            <label className="sr-only" htmlFor={`${chartId}-find`}>
              Find card
            </label>
            <input
              ref={findRef}
              id={`${chartId}-find`}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Find card"
              autoComplete="off"
            />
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
          </form>
        ) : null}
        {moreOpen ? (
          <div className="chart-more-menu" role="menu" aria-label="More chart tools">
            <div className="chart-more-shapes" role="group" aria-label="Line shape">
              {EDGE_SHAPES.map(([shape, label]) => (
                <button
                  key={shape}
                  type="button"
                  role="menuitemradio"
                  aria-checked={edgeShape === shape}
                  aria-label={label}
                  title={label}
                  onClick={() => onEdgeShape(shape)}
                >
                  {icons.lines}
                  <span>{label.replace(" lines", "")}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              role="menuitem"
              aria-pressed={draw}
              onClick={() => {
                onDraw(!draw);
                onErase(false);
              }}
            >
              {icons.draw}
              <span>Draw</span>
            </button>
            <button
              type="button"
              role="menuitem"
              aria-pressed={erase}
              onClick={() => {
                onErase(!erase);
                onDraw(false);
              }}
            >
              {icons.erase}
              <span>Eraser</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                void exportPng();
                setMoreOpen(false);
              }}
            >
              {icons.download}
              <span>PNG</span>
            </button>
            <button
              type="button"
              role="menuitem"
              aria-pressed={shortcutsOpen}
              onClick={() => {
                onShortcuts(!shortcutsOpen);
                setMoreOpen(false);
              }}
            >
              {icons.shortcuts}
              <span>Shortcuts</span>
            </button>
          </div>
        ) : null}
        {shortcutsOpen ? (
          <div className="chart-shortcuts" role="dialog" aria-label="Chart shortcuts">
            <ul>
              {SHORTCUTS.map(([name, keys]) => (
                <li key={name}>
                  <span>{name}</span>
                  <kbd>{keys}</kbd>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Panel>
      {minimap ? (
        <MiniMap pannable zoomable position="bottom-right" bgColor="#0c2240" maskColor="rgba(6, 16, 32, 0.55)" nodeColor="#9ec4ff" />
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
