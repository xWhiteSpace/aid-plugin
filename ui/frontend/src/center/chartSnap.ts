export const SNAP_GRID: [number, number] = [16, 16];

export function snapValue(value: number, grid: number): number {
  if (!grid) return value;
  return Math.round(value / grid) * grid;
}

export function snapPoint(
  point: { x: number; y: number },
  grid: [number, number] = SNAP_GRID,
): { x: number; y: number } {
  return { x: snapValue(point.x, grid[0]), y: snapValue(point.y, grid[1]) };
}
