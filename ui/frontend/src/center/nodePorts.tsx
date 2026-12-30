import { Handle, Position } from "@xyflow/react";

const SIDES: Array<{ id: string; position: Position }> = [
  { id: "top", position: Position.Top },
  { id: "right", position: Position.Right },
  { id: "bottom", position: Position.Bottom },
  { id: "left", position: Position.Left },
];

const CORNERS: Array<{ id: string; style: { top?: number | string; right?: number | string; bottom?: number | string; left?: number | string } }> = [
  { id: "nw", style: { top: 0, left: 0 } },
  { id: "ne", style: { top: 0, left: "100%" } },
  { id: "sw", style: { top: "100%", left: 0 } },
  { id: "se", style: { top: "100%", left: "100%" } },
];

export function NodePorts({ parentLimit = false }: { parentLimit?: boolean }) {
  return (
    <>
      <Handle id="body" type="source" position={Position.Right} className="chart-body-handle" />
      {SIDES.map((side) => (
        <Handle key={`s-${side.id}`} id={`s-${side.id}`} type="source" position={side.position} />
      ))}
      {SIDES.map((side) => (
        <Handle
          key={`t-${side.id}`}
          id={`t-${side.id}`}
          type="target"
          position={side.position}
          isConnectableEnd
        />
      ))}
      {CORNERS.map((corner) => (
        <Handle
          key={`s-${corner.id}`}
          id={`s-${corner.id}`}
          type="source"
          position={Position.Top}
          style={corner.style}
        />
      ))}
      {CORNERS.map((corner) => (
        <Handle
          key={`t-${corner.id}`}
          id={`t-${corner.id}`}
          type="target"
          position={Position.Top}
          style={corner.style}
        />
      ))}
      {parentLimit ? <span className="sr-only">One parent</span> : null}
    </>
  );
}
