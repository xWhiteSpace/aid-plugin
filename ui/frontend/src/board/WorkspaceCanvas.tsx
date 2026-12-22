import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Handle,
  MarkerType,
  NodeResizer,
  Position,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeMouseHandler,
  type NodeTypes,
  type OnEdgesChange,
  type OnNodesChange,
} from "@xyflow/react";
import { api } from "../api";
import { AidCanvas } from "../canvas/AidCanvas";
import type { ThreadItem } from "../thread/types";
import {
  NOTE_COLORS,
  asCanvas,
  edgeBetween,
  emptyCanvas,
  fileNode,
  groupNode,
  isNote,
  itemId,
  nodeFromItem,
  noteNode,
  paint,
  type JsonCanvasEdge,
  type JsonCanvasFile,
  type JsonCanvasNode,
} from "./jsonCanvas";

type BoardData = {
  canvas: JsonCanvasNode;
  onNote: (id: string, text: string) => void;
};

function BoardNode({ data, selected, id }: { data: BoardData; selected?: boolean; id: string }) {
  const node = data.canvas;
  const fill = paint(node.color);
  const note = isNote(node);
  return (
    <div
      className={`board-node type-${node.type}${note ? " note" : ""}${selected ? " selected" : ""}`}
      style={fill ? { borderColor: fill, background: note ? fill : undefined } : undefined}
    >
      <NodeResizer isVisible={selected} minWidth={120} minHeight={60} />
      <Handle type="target" position={Position.Left} />
      {node.type === "group" ? <div className="board-group-label">{node.label || "Group"}</div> : null}
      {note ? (
        <textarea
          className="board-note nodrag nowheel"
          aria-label="Note text"
          value={node.text || ""}
          onChange={(event) => data.onNote(id, event.target.value)}
        />
      ) : null}
      {node.type === "text" && !note ? (
        <>
          <span className="board-kind">{node.aid?.kind || "item"}</span>
          <strong>{node.aid?.title || node.text}</strong>
        </>
      ) : null}
      {node.type === "file" ? (
        <>
          <span className="board-kind">{node.aid?.kind || "file"}</span>
          <strong>{node.aid?.title || node.file}</strong>
          <div className="board-meta">{node.file}{node.subpath || ""}</div>
        </>
      ) : null}
      {node.type === "link" ? (
        <>
          <span className="board-kind">{node.aid?.kind || "link"}</span>
          <strong>{node.aid?.title || node.url}</strong>
          <div className="board-meta">{node.url}</div>
        </>
      ) : null}
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

const nodeTypes = { board: BoardNode } satisfies NodeTypes;

function toFlowNodes(canvas: JsonCanvasFile, onNote: (id: string, text: string) => void): Node<BoardData>[] {
  return canvas.nodes.map((row) => ({
    id: row.id,
    type: "board",
    position: { x: row.x, y: row.y },
    width: row.width,
    height: row.height,
    style: { width: row.width, height: row.height },
    data: { canvas: row, onNote },
    zIndex: row.type === "group" ? 0 : 1,
  }));
}

function toFlowEdges(canvas: JsonCanvasFile): Edge[] {
  return canvas.edges.map((row) => ({
    id: row.id,
    source: row.fromNode,
    target: row.toNode,
    label: row.label,
    markerEnd: row.toEnd === "none" ? undefined : { type: MarkerType.ArrowClosed },
    markerStart: row.fromEnd === "arrow" ? { type: MarkerType.ArrowClosed } : undefined,
    style: { stroke: paint(row.color) || "#6cb6ff" },
    data: { canvas: row },
  }));
}

function fromFlow(nodes: Node<BoardData>[], edges: Edge[], previous: JsonCanvasFile): JsonCanvasFile {
  const byId = new Map(previous.nodes.map((row) => [row.id, row]));
  const nextNodes = nodes.map((node) => {
    const prior = byId.get(node.id) || node.data.canvas;
    const width = Math.round(node.measured?.width || node.width || prior.width);
    const height = Math.round(node.measured?.height || node.height || prior.height);
    return {
      ...prior,
      ...node.data.canvas,
      id: node.id,
      x: Math.round(node.position.x),
      y: Math.round(node.position.y),
      width,
      height,
    };
  });
  const edgeById = new Map(previous.edges.map((row) => [row.id, row]));
  const nextEdges: JsonCanvasEdge[] = edges.map((edge) => {
    const prior = (edge.data as { canvas?: JsonCanvasEdge } | undefined)?.canvas || edgeById.get(edge.id);
    return {
      ...(prior || { id: edge.id, fromNode: edge.source, toNode: edge.target }),
      id: edge.id,
      fromNode: edge.source,
      toNode: edge.target,
    };
  });
  const rest = { ...previous };
  delete rest.name;
  delete rest.path;
  return { ...rest, nodes: nextNodes, edges: nextEdges };
}

function BoardInner() {
  const { fitView } = useReactFlow();
  const [names, setNames] = useState<string[]>([]);
  const [name, setName] = useState("workspace");
  const [canvas, setCanvas] = useState<JsonCanvasFile>(emptyCanvas());
  const [items, setItems] = useState<ThreadItem[]>([]);
  const [pick, setPick] = useState("");
  const [filePath, setFilePath] = useState("README.md");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node<BoardData>>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  const onNote = useCallback((id: string, text: string) => {
    setCanvas((current) => ({
      ...current,
      nodes: current.nodes.map((row) => (row.id === id ? { ...row, text } : row)),
    }));
    setNodes((current) =>
      current.map((node) =>
        node.id === id ? { ...node, data: { ...node.data, canvas: { ...node.data.canvas, text } } } : node,
      ),
    );
  }, [setNodes]);

  const applyCanvas = useCallback((next: JsonCanvasFile) => {
    const clean = asCanvas(next);
    setCanvas(clean);
    setNodes(toFlowNodes(clean, onNote));
    setEdges(toFlowEdges(clean));
  }, [onNote, setEdges, setNodes]);

  const refreshList = useCallback(async () => {
    const listed = await api.canvases();
    setNames(listed.canvases);
  }, []);

  useEffect(() => {
    void refreshList().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Could not list canvases");
    });
    void api.thread().then((payload) => setItems(payload.items)).catch(() => setItems([]));
  }, [refreshList]);

  useEffect(() => {
    if (!nodes.length) return;
    const frame = window.requestAnimationFrame(() => {
      void fitView({ padding: 0.16, minZoom: 0.4, maxZoom: 1.2 });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [fitView, canvas.nodes.length, nodes.length]);

  const selected = canvas.nodes.find((row) => row.id === selectedId) || null;

  const handleNodesChange: OnNodesChange<Node<BoardData>> = (changes) => {
    onNodesChange(changes);
  };

  const handleEdgesChange: OnEdgesChange = (changes) => {
    onEdgesChange(changes);
  };

  const onNodeClick: NodeMouseHandler = (_event, node) => {
    setSelectedId(node.id);
  };

  function snapshot(): JsonCanvasFile {
    return fromFlow(nodes, edges, canvas);
  }

  function addNode(node: JsonCanvasNode) {
    const next = snapshot();
    next.nodes = next.nodes.concat(node);
    applyCanvas(next);
    setSelectedId(node.id);
  }

  function onConnect(connection: Connection) {
    if (!connection.source || !connection.target) return;
    const next = snapshot();
    const from = next.nodes.find((row) => row.id === connection.source);
    const to = next.nodes.find((row) => row.id === connection.target);
    next.edges = next.edges.concat(edgeBetween(connection.source, connection.target, from, to));
    applyCanvas(next);
  }

  async function openNamed(nextName: string) {
    setError(null);
    setNotice(null);
    try {
      const loaded = await api.canvas(nextName);
      setName(nextName);
      applyCanvas(loaded);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open canvas");
    }
  }

  async function saveNamed() {
    setError(null);
    setNotice(null);
    const next = snapshot();
    try {
      const saved = await api.saveCanvas(name, next);
      applyCanvas(saved);
      await refreshList();
      const drafts = [];
      const nodeMap = new Map(saved.nodes.map((row) => [row.id, row]));
      const thread = items.length ? { items, links: (await api.thread()).links } : await api.thread();
      const known = new Set(thread.links.map((row) => `${row.from_id}|${row.type}|${row.to_id}`));
      for (const edge of saved.edges) {
        const from = nodeMap.get(edge.fromNode);
        const to = nodeMap.get(edge.toNode);
        const fromItem = from ? itemId(from) : null;
        const toItem = to ? itemId(to) : null;
        if (!fromItem || !toItem) continue;
        const typ = edge.aid?.type || "relates_to";
        const key = `${fromItem}|${typ}|${toItem}`;
        if (known.has(key)) continue;
        drafts.push({ op: "create" as const, from: fromItem, type: typ, to: toItem });
      }
      if (drafts.length) {
        try {
          await api.threadSave(drafts);
        } catch (err) {
          setNotice(err instanceof Error ? err.message : "Canvas saved; a relationship was not written");
          return;
        }
      }
      setNotice(`Saved ${saved.path || `${name}.canvas`}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save canvas");
    }
  }

  function setNoteColor(color: string) {
    if (!selected || !isNote(selected)) return;
    const next = snapshot();
    next.nodes = next.nodes.map((row) => (row.id === selected.id ? { ...row, color } : row));
    applyCanvas(next);
  }

  const itemChoices = useMemo(() => items.slice(0, 200), [items]);

  return (
    <div className="pane-body thread-pane board-pane">
      <div className="chart-panel thread-toolbar">
        <label className="thread-switch">
          Canvas
          <select
            aria-label="Open canvas"
            value={names.includes(name) ? name : ""}
            onChange={(event) => {
              if (event.target.value) void openNamed(event.target.value);
            }}
          >
            <option value="">Open…</option>
            {names.map((row) => (
              <option key={row} value={row}>{row}</option>
            ))}
          </select>
        </label>
        <input
          aria-label="Canvas name"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <button type="button" onClick={() => { applyCanvas(emptyCanvas()); setNotice(null); }}>New</button>
        <button type="button" onClick={() => void saveNamed()}>Save</button>
        <button type="button" onClick={() => addNode(noteNode(40 + canvas.nodes.length * 24, 40 + canvas.nodes.length * 16))}>Note</button>
        <button type="button" onClick={() => addNode(groupNode(20, 20))}>Group</button>
        <label className="thread-switch">
          File
          <input aria-label="File path" value={filePath} onChange={(event) => setFilePath(event.target.value)} />
        </label>
        <button type="button" onClick={() => addNode(fileNode(filePath, 80, 80))}>Add file</button>
        <label className="thread-switch">
          Item
          <select aria-label="AID item" value={pick} onChange={(event) => setPick(event.target.value)}>
            <option value="">Choose…</option>
            {itemChoices.map((item) => (
              <option key={item.id} value={item.id}>{item.id} {item.title}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={!pick}
          onClick={() => {
            const item = items.find((row) => row.id === pick);
            if (item) addNode(nodeFromItem(item, 120, 120));
          }}
        >
          Add item
        </button>
        {selected && isNote(selected) ? (
          <div className="board-colors" role="group" aria-label="Note colour">
            {NOTE_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                aria-pressed={selected.color === color}
                style={{ background: paint(color) }}
                onClick={() => setNoteColor(color)}
              >
                {color}
              </button>
            ))}
          </div>
        ) : null}
        {error ? <span className="chart-alert" role="alert">{error}</span> : null}
        {notice ? <span className="chart-hint">{notice}</span> : null}
        {!canvas.nodes.length ? <span className="chart-hint">Add a note, file, item or group, then Save.</span> : null}
      </div>
      <div className="thread-body">
        <div className="chart">
          <AidCanvas
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={handleNodesChange}
            onEdgesChange={handleEdgesChange}
            onConnect={onConnect}
            onNodeClick={onNodeClick}
            onPaneClick={() => setSelectedId(null)}
            fitView
            minZoom={0.3}
            maxZoom={1.8}
            nodesDraggable
            nodesConnectable
            elementsSelectable
            panOnScroll
            deleteKeyCode={["Backspace", "Delete"]}
            aria-label="Workspace canvas"
          />
        </div>
      </div>
    </div>
  );
}

export function WorkspaceCanvas() {
  return (
    <ReactFlowProvider>
      <BoardInner />
    </ReactFlowProvider>
  );
}
