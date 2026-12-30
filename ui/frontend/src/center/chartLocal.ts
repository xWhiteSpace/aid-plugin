import type { Viewport } from "@xyflow/react";

export type EdgeShape = "bezier" | "step" | "straight";

export type ChartStroke = {
  id: string;
  points: Array<{ x: number; y: number }>;
};

export type ChartLocal = {
  viewport?: Viewport;
  minimap: boolean;
  snap: boolean;
  edgeShape: EdgeShape;
  collapsed: string[];
  sizes: Record<string, { width: number; height: number }>;
  rotations: Record<string, number>;
  strokes: ChartStroke[];
};

const PREFIX = "aid-chart:";

export function defaultChartLocal(): ChartLocal {
  return {
    minimap: true,
    snap: false,
    edgeShape: "bezier",
    collapsed: [],
    sizes: {},
    rotations: {},
    strokes: [],
  };
}

export function chartLocalKey(chartId: string): string {
  return `${PREFIX}${chartId}`;
}

export function readChartLocal(chartId: string, storage: Pick<Storage, "getItem"> | null = typeof localStorage === "undefined" ? null : localStorage): ChartLocal {
  const fallback = defaultChartLocal();
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(chartLocalKey(chartId));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<ChartLocal>;
    return {
      ...fallback,
      ...parsed,
      sizes: parsed.sizes || {},
      rotations: parsed.rotations || {},
      strokes: parsed.strokes || [],
      collapsed: parsed.collapsed || [],
    };
  } catch {
    return fallback;
  }
}

export function writeChartLocal(
  chartId: string,
  next: ChartLocal,
  storage: Pick<Storage, "setItem"> | null = typeof localStorage === "undefined" ? null : localStorage,
): void {
  if (!storage) return;
  storage.setItem(chartLocalKey(chartId), JSON.stringify(next));
}

export function patchChartLocal(chartId: string, patch: Partial<ChartLocal>): ChartLocal {
  const next = { ...readChartLocal(chartId), ...patch };
  writeChartLocal(chartId, next);
  return next;
}
