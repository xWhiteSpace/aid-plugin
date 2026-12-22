import type { TabNode, WorkspaceModelInput } from "react-resizable-panels";
import { eachTabset, isPaneId, paneTab, type PaneTabData } from "./panes";

export const SNAP_ZONES = ["ul", "uc", "ur", "ll", "lc", "lr"] as const;
export type SnapZone = (typeof SNAP_ZONES)[number];

export const SNAP_LABELS: Record<SnapZone, string> = {
  ul: "Upper left",
  uc: "Upper center",
  ur: "Upper right",
  ll: "Lower left",
  lc: "Lower center",
  lr: "Lower right",
};

type ModelLike = {
  root: { type: "tabset"; tabs: { id: string }[] } | { type: "split"; children: unknown[] };
  floating?: { tabs: { id: string }[] }[];
};

function tabsIn(model: ModelLike): TabNode<PaneTabData>[] {
  const tabs: TabNode<PaneTabData>[] = [];
  eachTabset(model as Parameters<typeof eachTabset>[0], (tabset) => {
    tabset.tabs.forEach((tab) => {
      if (isPaneId(tab.id)) tabs.push(paneTab(tab.id));
    });
  });
  return tabs;
}

function cell(id: SnapZone, tabs: TabNode<PaneTabData>[]) {
  return {
    type: "tabset" as const,
    id: `snap-${id}`,
    keepWhenEmpty: true,
    collapsible: true,
    minWidth: "120px",
    minHeight: "80px",
    selectedId: tabs[0]?.id,
    tabs,
  };
}

export function snapLayout(
  model: ModelLike,
  tabId: string,
  zone: SnapZone,
): WorkspaceModelInput<PaneTabData> {
  const all = tabsIn(model);
  const moved = all.find((tab) => tab.id === tabId);
  const rest = all.filter((tab) => tab.id !== tabId);
  const buckets: Record<SnapZone, TabNode<PaneTabData>[]> = {
    ul: [],
    uc: [],
    ur: [],
    ll: [],
    lc: [],
    lr: [],
  };
  if (moved) buckets[zone].push(moved);
  const home: SnapZone = zone.startsWith("u") ? "lc" : "uc";
  rest.forEach((tab) => buckets[home].push(tab));
  return {
    version: 1,
    root: {
      type: "split",
      id: "split-root",
      orientation: "vertical",
      children: [
        {
          type: "split",
          id: "split-upper",
          orientation: "horizontal",
          size: "50%",
          children: [cell("ul", buckets.ul), cell("uc", buckets.uc), cell("ur", buckets.ur)],
        },
        {
          type: "split",
          id: "split-lower",
          orientation: "horizontal",
          children: [cell("ll", buckets.ll), cell("lc", buckets.lc), cell("lr", buckets.lr)],
        },
      ],
    },
  };
}

export function zoneAt(clientX: number, clientY: number, box: DOMRect): SnapZone | null {
  if (clientX < box.left || clientX > box.right || clientY < box.top || clientY > box.bottom) return null;
  const col = Math.min(2, Math.floor(((clientX - box.left) / box.width) * 3));
  const row = clientY < box.top + box.height / 2 ? 0 : 1;
  return SNAP_ZONES[row * 3 + col];
}
