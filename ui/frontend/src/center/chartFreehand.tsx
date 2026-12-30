import { useRef, type PointerEvent } from "react";
import { ViewportPortal, useReactFlow } from "@xyflow/react";
import type { ChartStroke } from "./chartLocal";

type Props = {
  active: boolean;
  erase: boolean;
  strokes: ChartStroke[];
  onChange: (strokes: ChartStroke[]) => void;
};

function nearStroke(stroke: ChartStroke, point: { x: number; y: number }, radius = 12): boolean {
  return stroke.points.some((item) => Math.hypot(item.x - point.x, item.y - point.y) <= radius);
}

export function ChartFreehand({ active, erase, strokes, onChange }: Props) {
  const flow = useReactFlow();
  const drawing = useRef<ChartStroke | null>(null);

  function pointFrom(event: PointerEvent<SVGSVGElement>) {
    return flow.screenToFlowPosition({ x: event.clientX, y: event.clientY });
  }

  function onPointerDown(event: PointerEvent<SVGSVGElement>) {
    if (!active) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = pointFrom(event);
    if (erase) {
      onChange(strokes.filter((stroke) => !nearStroke(stroke, point)));
      return;
    }
    drawing.current = { id: `ink-${Date.now()}`, points: [point] };
    onChange([...strokes, drawing.current]);
  }

  function onPointerMove(event: PointerEvent<SVGSVGElement>) {
    if (!active) return;
    const point = pointFrom(event);
    if (erase && event.buttons) {
      onChange(strokes.filter((stroke) => !nearStroke(stroke, point)));
      return;
    }
    if (!drawing.current) return;
    drawing.current = { ...drawing.current, points: [...drawing.current.points, point] };
    onChange([...strokes.filter((stroke) => stroke.id !== drawing.current?.id), drawing.current]);
  }

  function onPointerUp() {
    drawing.current = null;
  }

  return (
    <ViewportPortal>
      <svg
        className={`chart-freehand${active ? " active" : ""}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      >
        {strokes.map((stroke) => (
          <polyline
            key={stroke.id}
            fill="none"
            stroke="#9ec4ff"
            strokeWidth={2}
            points={stroke.points.map((point) => `${point.x},${point.y}`).join(" ")}
          />
        ))}
      </svg>
    </ViewportPortal>
  );
}
