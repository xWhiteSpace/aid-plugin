import type { ThreadItem, ThreadLane } from "./types";

export const LANE_WIDTH = 236;
export const LANE_COLLAPSED = 72;
export const CARD_HEIGHT = 88;
export const CARD_GAP = 12;
export const LANE_PAD = 16;
export const LANE_HEAD = 48;

export type LaneGroup = {
  lane: ThreadLane;
  items: ThreadItem[];
  count: number;
  collapsed: boolean;
};

export function groupByLane(
  items: ThreadItem[],
  lanes: ThreadLane[],
  collapsed: Record<string, boolean> = {},
  filter: string[] | null = null,
): LaneGroup[] {
  const allowed = filter && filter.length ? new Set(filter) : null;
  return lanes
    .filter((lane) => !allowed || allowed.has(lane.id))
    .map((lane) => {
      const grouped = items.filter((item) => item.lane === lane.id);
      return {
        lane,
        items: grouped,
        count: grouped.length,
        collapsed: !!collapsed[lane.id],
      };
    });
}

export function laneSize(group: LaneGroup): { width: number; height: number } {
  if (group.collapsed) {
    return { width: LANE_COLLAPSED, height: Math.max(160, LANE_HEAD + 48) };
  }
  const rows = Math.max(1, group.items.length);
  return {
    width: LANE_WIDTH,
    height: LANE_HEAD + LANE_PAD + rows * (CARD_HEIGHT + CARD_GAP) + LANE_PAD,
  };
}

export function cardPosition(index: number): { x: number; y: number } {
  return {
    x: LANE_PAD,
    y: LANE_HEAD + index * (CARD_HEIGHT + CARD_GAP),
  };
}

export function laneOffset(groups: LaneGroup[], index: number): number {
  let x = 0;
  for (let i = 0; i < index; i += 1) {
    x += laneSize(groups[i]).width + 16;
  }
  return x;
}
