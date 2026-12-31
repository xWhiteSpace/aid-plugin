import { Handle, Position } from "@xyflow/react";

const SIDES: Array<{ id: string; position: Position }> = [
  { id: "top", position: Position.Top },
  { id: "right", position: Position.Right },
  { id: "bottom", position: Position.Bottom },
  { id: "left", position: Position.Left },
];

export function NodePorts({ parentLimit = false }: { parentLimit?: boolean }) {
  return (
    <>
      {SIDES.map((side) => (
        <Handle
          key={`t-${side.id}`}
          id={`t-${side.id}`}
          type="target"
          position={side.position}
          className="chart-side-handle nodrag nopan"
          isConnectableStart={false}
          isConnectableEnd
        />
      ))}
      {SIDES.map((side) => (
        <Handle
          key={`s-${side.id}`}
          id={`s-${side.id}`}
          type="source"
          position={side.position}
          className="chart-side-handle nodrag nopan"
          isConnectableStart
          isConnectableEnd
        />
      ))}
      {parentLimit ? <span className="sr-only">One parent</span> : null}
    </>
  );
}
