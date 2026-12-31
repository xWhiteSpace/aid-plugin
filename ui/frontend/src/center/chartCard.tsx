import { createContext, useContext, useRef, type PointerEvent, type ReactNode } from "react";
import { NodeResizer, useViewport } from "@xyflow/react";

type CardChrome = {
  interactive: boolean;
  sizes: Record<string, { width: number; height: number }>;
  rotations: Record<string, number>;
  onSize: (id: string, size: { width: number; height: number }) => void;
  onRotate: (id: string, degrees: number) => void;
};

const ChartCardContext = createContext<CardChrome>({
  interactive: true,
  sizes: {},
  rotations: {},
  onSize: () => undefined,
  onRotate: () => undefined,
});

export function ChartCardProvider({ value, children }: { value: CardChrome; children: ReactNode }) {
  return <ChartCardContext.Provider value={value}>{children}</ChartCardContext.Provider>;
}

export function useChartCard(): CardChrome {
  return useContext(ChartCardContext);
}

export function ChartCardShell({
  id,
  selected,
  children,
}: {
  id: string;
  selected?: boolean;
  children: ReactNode;
}) {
  const chrome = useChartCard();
  const { zoom } = useViewport();
  const compact = zoom < 0.55;
  const size = chrome.sizes[id];
  const rotation = chrome.rotations[id] || 0;
  const spin = useRef<{ start: number; base: number } | null>(null);

  function onRotateDown(event: PointerEvent<HTMLButtonElement>) {
    if (!chrome.interactive) return;
    event.stopPropagation();
    event.preventDefault();
    const box = (event.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    spin.current = {
      start: Math.atan2(event.clientY - cy, event.clientX - cx),
      base: rotation,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onRotateMove(event: PointerEvent<HTMLButtonElement>) {
    if (!spin.current) return;
    const box = (event.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    const angle = Math.atan2(event.clientY - cy, event.clientX - cx);
    const next = spin.current.base + ((angle - spin.current.start) * 180) / Math.PI;
    chrome.onRotate(id, next);
  }

  function onRotateUp() {
    spin.current = null;
  }

  return (
    <div
      className={`chart-card-shell${compact ? " compact" : ""}`}
      style={{
        width: size?.width,
        height: size?.height,
        transform: rotation ? `rotate(${rotation}deg)` : undefined,
      }}
    >
      {chrome.interactive ? (
        <NodeResizer
          isVisible={Boolean(selected)}
          minWidth={120}
          minHeight={40}
          handleClassName="chart-resize-handle"
          lineClassName="chart-resize-line"
          onResizeEnd={(_event, params) => chrome.onSize(id, { width: params.width, height: params.height })}
        />
      ) : null}
      {children}
      {chrome.interactive && selected ? (
        <button
          type="button"
          className="chart-rotate nodrag nopan"
          aria-label="Rotate card"
          onPointerDown={onRotateDown}
          onPointerMove={onRotateMove}
          onPointerUp={onRotateUp}
        />
      ) : null}
    </div>
  );
}
