import { forwardRef, useCallback, useImperativeHandle, useRef, useState } from "react";
import {
  TabCloseButton,
  TabsetCollapseButton,
  TabsetMaximizeButton,
  Workspace,
  useWorkspaceRef,
  type TabNode,
  type TabRenderProps,
  type WorkspaceModel,
  type WorkspaceModelInput,
} from "react-resizable-panels";
import { PaneHost } from "./PaneHost";
import { SnapOverlay } from "./SnapOverlay";
import {
  WORKSPACE_STORAGE_KEY,
  defaultWorkspaceModel,
  eachTabset,
  isPaneId,
  loadWorkspaceModel,
  paneTab,
  tabsetExists,
  tabsetIdForPane,
  type PaneId,
  type PaneTabData,
} from "./panes";

export type WorkspaceHandle = {
  openPane: (pane: PaneId) => void;
  resetLayout: () => void;
};

function isNarrow(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(max-width: 899px)").matches;
}

function readSaved(): string | null {
  try {
    return window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
  } catch {
    return null;
  }
}

function selectedPane(model: WorkspaceModel<PaneTabData>, tabsetId: string | undefined): PaneId | null {
  if (!tabsetId) return null;
  let pane: PaneId | null = null;
  eachTabset(model, (tabset) => {
    if (tabset.id !== tabsetId || !tabset.selectedId || !isPaneId(tabset.selectedId)) return;
    pane = tabset.selectedId;
  });
  return pane;
}

function renderTab(tab: TabNode<PaneTabData>, props: TabRenderProps) {
  return (
    <div {...props}>
      <span className="ws-tab-label">{tab.title}</span>
      <TabCloseButton className="ws-close" />
    </div>
  );
}

function renderTabsetToolbar() {
  return (
    <>
      <TabsetCollapseButton
        className="ws-tool"
        title={({ isCollapsed }) => (isCollapsed ? "Restore window" : "Minimize window")}
      >
        {({ isCollapsed }) => (isCollapsed ? "▢" : "—")}
      </TabsetCollapseButton>
      <TabsetMaximizeButton
        className="ws-tool"
        title={({ isMaximized }) => (isMaximized ? "Restore window" : "Maximize window")}
      >
        {({ isMaximized }) => (isMaximized ? "❐" : "□")}
      </TabsetMaximizeButton>
    </>
  );
}

function renderTabContent(tab: TabNode<PaneTabData>) {
  return <PaneHost pane={tab.data.pane} />;
}

export const AidWorkspace = forwardRef<WorkspaceHandle, { onPaneFocused: (pane: PaneId) => void }>(
  function AidWorkspace({ onPaneFocused }, ref) {
    const workspaceRef = useWorkspaceRef<PaneTabData>();
    const hostRef = useRef<HTMLDivElement>(null);
    const collapsibleIds = useRef(new Set<string>());
    const [layoutEpoch, setLayoutEpoch] = useState(0);
    const [initialModel, setInitialModel] = useState(() => loadWorkspaceModel(readSaved(), isNarrow()));

    const persist = useCallback((model: WorkspaceModel<PaneTabData> | WorkspaceModelInput<PaneTabData>) => {
      try {
        window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(model));
      } catch {
        /* private mode */
      }
    }, []);

    useImperativeHandle(ref, () => ({
      openPane(pane) {
        const api = workspaceRef.current;
        if (!api) return;
        const model = api.getModel();
        const tabsetId = tabsetIdForPane(model, pane);
        if (tabsetId) {
          if (model.maximizedTabsetId && model.maximizedTabsetId !== tabsetId) api.restoreTabset();
          api.expandTabset(tabsetId);
          api.selectTab(pane);
          return;
        }
        const tab = paneTab(pane);
        if (tabsetExists(model, "tabset-center")) {
          api.addTab(tab, { tabsetId: "tabset-center", select: true });
        } else {
          api.addTab(tab, { select: true, target: { edge: "right" }, size: "320px" });
        }
      },
      resetLayout() {
        const next = defaultWorkspaceModel(isNarrow());
        persist(next);
        setInitialModel(next);
        setLayoutEpoch((epoch) => epoch + 1);
      },
    }), [persist, workspaceRef]);

    return (
      <div className="aid-workspace-host" ref={hostRef}>
        <Workspace
          key={layoutEpoch}
          className="aid-workspace"
          id="aid-workspace"
          aria-label="Panels"
          workspaceRef={workspaceRef}
          defaultModel={initialModel}
          hiddenTabBehavior="keep-mounted"
          lazyTabContent
          renderTab={renderTab}
          renderTabContent={renderTabContent}
          renderTabsetToolbar={renderTabsetToolbar}
          onModelChanged={(model, meta) => {
            persist(model);
            const api = workspaceRef.current;
            if (api) {
              eachTabset(model, (tabset) => {
                if (!tabset.id || tabset.collapsible === true || collapsibleIds.current.has(tabset.id)) return;
                collapsibleIds.current.add(tabset.id);
                api.updateTabset(tabset.id, { collapsible: true });
              });
            }
            if (meta.reason !== "select" && meta.reason !== "add" && meta.reason !== "move") return;
            const pane = selectedPane(model, workspaceRef.current?.getActiveTabsetId());
            if (pane) onPaneFocused(pane);
          }}
        />
        <SnapOverlay
          hostRef={hostRef}
          workspaceRef={workspaceRef}
          onSnapped={() => {
            const api = workspaceRef.current;
            if (api) persist(api.getModel());
          }}
        />
      </div>
    );
  },
);
