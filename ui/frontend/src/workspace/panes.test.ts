import { describe, expect, it } from "vitest";
import {
  defaultWorkspaceModel,
  eachTabset,
  loadWorkspaceModel,
  paneTab,
  tabsetIdForPane,
  WORKSPACE_STORAGE_KEY,
} from "./panes";
import type { TabNode } from "react-resizable-panels";
import type { PaneTabData } from "./panes";

describe("workspace panes", () => {
  it("starts as three blocks: GitHub, center tabs, chat", () => {
    const model = defaultWorkspaceModel(false);
    expect(model.root.type).toBe("split");
    if (model.root.type !== "split") return;
    expect(model.root.orientation).toBe("horizontal");
    expect(model.root.children.map((child) => child.id)).toEqual([
      "tabset-github",
      "tabset-center",
      "tabset-chat",
    ]);
    expect(tabsetIdForPane(model, "projects")).toBe("tabset-center");
    expect(tabsetIdForPane(model, "chat")).toBe("tabset-chat");
    expect(tabsetIdForPane(model, "github")).toBe("tabset-github");
  });

  it("stacks the same blocks on a narrow viewport", () => {
    const model = defaultWorkspaceModel(true);
    expect(model.root.type).toBe("split");
    if (model.root.type !== "split") return;
    expect(model.root.orientation).toBe("vertical");
  });

  it("restores a saved layout and drops unknown tabs", () => {
    const saved = defaultWorkspaceModel(false);
    if (saved.root.type !== "split") throw new Error("expected split");
    const center = saved.root.children[1];
    if (center.type !== "tabset") throw new Error("expected center tabset");
    center.tabs.push({ id: "obsolete", title: "Old", data: { pane: "projects" } } as TabNode<PaneTabData>);
    const loaded = loadWorkspaceModel(JSON.stringify(saved), false);
    const ids: string[] = [];
    eachTabset(loaded, (tabset) => tabset.tabs.forEach((tab) => ids.push(tab.id)));
    expect(ids).toContain("issues");
    expect(ids).not.toContain("obsolete");
    expect(WORKSPACE_STORAGE_KEY).toBe("aid-ui-workspace-v3");
    if (saved.root.type !== "split") throw new Error("expected split");
    expect(saved.root.children[0]).toMatchObject({ id: "tabset-github", size: "10%" });
    expect(saved.root.children[1]).toMatchObject({ id: "tabset-center", size: "80%" });
    expect(saved.root.children[2]).toMatchObject({ id: "tabset-chat", size: "10%" });
  });

  it("ignores a corrupt save and uses the default", () => {
    const loaded = loadWorkspaceModel("{", false);
    expect(tabsetIdForPane(loaded, "hierarchy")).toBe("tabset-center");
    expect(paneTab("chat").title).toBe("Chat");
  });
});
