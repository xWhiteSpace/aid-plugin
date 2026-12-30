import {
  BaseEdge,
  EdgeLabelRenderer,
  Position,
  getBezierPath,
  useInternalNode,
  type Edge,
  type EdgeProps,
  type InternalNode,
  type Node,
} from "@xyflow/react";

type Point = { x: number; y: number };

const IDLE_EDGE = { stroke: "rgba(168, 206, 255, 0.62)", strokeWidth: 1 };
const FLOW_EDGE = { stroke: "#22c55e", strokeWidth: 2 };

export function withFlowingEdges(
  edges: Edge[],
  picked: { kind: "node" | "edge"; id: string } | null,
): Edge[] {
  return edges.map((edge) => {
    const hot =
      picked?.kind === "node"
        ? edge.source === picked.id || edge.target === picked.id
        : picked?.kind === "edge" && edge.id === picked.id;
    return { ...edge, animated: Boolean(hot), style: hot ? FLOW_EDGE : IDLE_EDGE };
  });
}

function nodeBox(node: InternalNode<Node>) {
  const width = node.measured.width ?? node.width ?? 160;
  const height = node.measured.height ?? node.height ?? 56;
  const { x, y } = node.internals.positionAbsolute;
  return { x, y, width, height, cx: x + width / 2, cy: y + height / 2 };
}

export function getNodeIntersection(intersectionNode: InternalNode<Node>, targetNode: InternalNode<Node>): Point {
  const box = nodeBox(intersectionNode);
  const target = nodeBox(targetNode);
  const w = box.width / 2;
  const h = box.height / 2;
  const xx1 = (target.cx - box.cx) / (2 * w) - (target.cy - box.cy) / (2 * h);
  const yy1 = (target.cx - box.cx) / (2 * w) + (target.cy - box.cy) / (2 * h);
  const a = 1 / (Math.abs(xx1) + Math.abs(yy1) || 1);
  const xx3 = a * xx1;
  const yy3 = a * yy1;
  return {
    x: w * (xx3 + yy3) + box.cx,
    y: h * (-xx3 + yy3) + box.cy,
  };
}

export function getEdgePosition(node: InternalNode<Node>, point: Point): Position {
  const box = nodeBox(node);
  const px = Math.round(point.x);
  const py = Math.round(point.y);
  if (px <= Math.round(box.x) + 1) return Position.Left;
  if (px >= Math.round(box.x + box.width) - 1) return Position.Right;
  if (py <= Math.round(box.y) + 1) return Position.Top;
  if (py >= Math.round(box.y + box.height) - 1) return Position.Bottom;
  return Position.Top;
}

export function getEdgeParams(source: InternalNode<Node>, target: InternalNode<Node>) {
  const sourcePoint = getNodeIntersection(source, target);
  const targetPoint = getNodeIntersection(target, source);
  return {
    sx: sourcePoint.x,
    sy: sourcePoint.y,
    tx: targetPoint.x,
    ty: targetPoint.y,
    sourcePos: getEdgePosition(source, sourcePoint),
    targetPos: getEdgePosition(target, targetPoint),
  };
}

export function FloatingEdge({ id, source, target, markerEnd, style, label }: EdgeProps) {
  const sourceNode = useInternalNode(source);
  const targetNode = useInternalNode(target);
  if (!sourceNode || !targetNode) return null;
  const { sx, sy, tx, ty, sourcePos, targetPos } = getEdgeParams(sourceNode, targetNode);
  const [path, labelX, labelY] = getBezierPath({
    sourceX: sx,
    sourceY: sy,
    sourcePosition: sourcePos,
    targetX: tx,
    targetY: ty,
    targetPosition: targetPos,
  });
  return (
    <>
      <BaseEdge id={id} path={path} markerEnd={markerEnd} style={style} />
      {label ? (
        <EdgeLabelRenderer>
          <div
            className="chart-edge-label nodrag nopan"
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
          >
            {label}
          </div>
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
}

export const floatingEdgeTypes = { floating: FloatingEdge };
