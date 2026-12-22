import { forwardRef, useCallback, useImperativeHandle, useRef, useState } from "react";
import {
  Separator,
  TabCloseButton,
  TabsetCollapseButton,
  TabsetMaximizeButton,
  Workspace,
  useWorkspaceRef,
  type Orientation,
  type TabNode,
  type TabRenderProps,
  type WorkspaceModel,
  type WorkspaceModelInput,
} from "react-resizable-panels";
import { icons } from "../icons";
import { PaneHost } from "./PaneHost";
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
        title={({ isCollapsed }) => (isCollapsed ? "Expand block" : "Collapse block")}
        aria-label="Collapse block"
      >
        {({ isCollapsed }) => (isCollapsed ? icons.expand : icons.collapse)}
      </TabsetCollapseButton>
      <TabsetMaximizeButton
        className="ws-tool"
        title={({ isMaximized }) => (isMaximized ? "Restore block" : "Expand block to fill the panels")}
        aria-label="Expand block to fill the panels"
      >
        {({ isMaximized }) => (isMaximized ? icons.restore : icons.maximize)}
      </TabsetMaximizeButton>
    </>
  );
}

function renderTabContent(tab: TabNode<PaneTabData>) {
  return <PaneHost pane={tab.data.pane} />;
}

function renderSeparator(orientation: Orientation) {
  return <Separator className={`ws-separator ws-separator-${orientation}`} />;
}

export const AidWorkspace = forwardRef<WorkspaceHandle, { onPaneFocused: (pane: PaneId) => void }>(
  function AidWorkspace({ onPaneFocused }, ref) {
    const workspaceRef = useWorkspaceRef<PaneTabData>();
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
        renderSeparator={renderSeparator}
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
    );
  },
);
