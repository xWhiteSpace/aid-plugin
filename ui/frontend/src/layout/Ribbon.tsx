import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { icons } from "../icons";
import type { RibbonCommand } from "../types";
import { RIBBON_TABS, commandsOnTab, tabForCommand, type RibbonTabId } from "./ribbonModel";

type Cmd = {
  id: RibbonCommand;
  label: string;
  icon: (typeof icons)[keyof typeof icons];
};

const COMMANDS: Record<RibbonCommand, Cmd> = {
  explorer: { id: "explorer", label: "Explorer", icon: icons.folder },
  workspace: { id: "workspace", label: "Development", icon: icons.projects },
  repository: { id: "repository", label: "Repository", icon: icons.repo },
  issues: { id: "issues", label: "Issues", icon: icons.issues },
  projects: { id: "projects", label: "Projects", icon: icons.projects },
  preview: { id: "preview", label: "Preview", icon: icons.preview },
  chat: { id: "chat", label: "Chat", icon: icons.chat },
  plan: { id: "plan", label: "Plan", icon: icons.plan },
  team: { id: "team", label: "AI Team", icon: icons.team },
  leaders: { id: "leaders", label: "Leader profiles", icon: icons.team },
  hire: { id: "hire", label: "Hire Engineer", icon: icons.hire },
  edit: { id: "edit", label: "Edit Engineer", icon: icons.edit },
  delete: { id: "delete", label: "Delete Engineer", icon: icons.trash },
  hierarchy: { id: "hierarchy", label: "Hierarchy", icon: icons.hierarchy },
  edges: { id: "edges", label: "Typed edges", icon: icons.hierarchy },
  zoomIn: { id: "zoomIn", label: "Zoom In", icon: icons.zoomIn },
  zoomOut: { id: "zoomOut", label: "Zoom Out", icon: icons.zoomOut },
  fitView: { id: "fitView", label: "Fit View", icon: icons.fitView },
  lock: { id: "lock", label: "Lock", icon: icons.lock },
};

type Props = {
  active: RibbonCommand;
  onCommand: (id: RibbonCommand) => void;
};

export function Ribbon({ active, onCommand }: Props) {
  const [tab, setTab] = useState<RibbonTabId>(() => tabForCommand(active));
  const tabRefs = useRef<Partial<Record<RibbonTabId, HTMLButtonElement | null>>>({});
  const cmdRefs = useRef<Partial<Record<RibbonCommand, HTMLButtonElement | null>>>({});
  const current = RIBBON_TABS.find((item) => item.id === tab) || RIBBON_TABS[0];

  useEffect(() => {
    setTab(tabForCommand(active));
  }, [active]);

  function focusTab(id: RibbonTabId) {
    setTab(id);
    tabRefs.current[id]?.focus();
  }

  function focusCmd(id: RibbonCommand) {
    cmdRefs.current[id]?.focus();
  }

  function onTabKey(event: KeyboardEvent<HTMLDivElement>) {
    const ids = RIBBON_TABS.map((item) => item.id);
    const index = ids.indexOf(tab);
    if (event.key === "ArrowRight") {
      event.preventDefault();
      focusTab(ids[(index + 1) % ids.length]);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      focusTab(ids[(index - 1 + ids.length) % ids.length]);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusTab(ids[0]);
    } else if (event.key === "End") {
      event.preventDefault();
      focusTab(ids[ids.length - 1]);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      const first = commandsOnTab(tab)[0];
      if (first) focusCmd(first);
    }
  }

  function onCommandKey(event: KeyboardEvent<HTMLDivElement>) {
    const ids = commandsOnTab(tab);
    const currentId = (event.target as HTMLElement).closest("button")?.getAttribute("data-cmd") as RibbonCommand | null;
    const index = Math.max(0, ids.indexOf(currentId || ids[0]));
    if (event.key === "ArrowRight") {
      event.preventDefault();
      focusCmd(ids[(index + 1) % ids.length]);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      focusCmd(ids[(index - 1 + ids.length) % ids.length]);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusCmd(ids[0]);
    } else if (event.key === "End") {
      event.preventDefault();
      focusCmd(ids[ids.length - 1]);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      tabRefs.current[tab]?.focus();
    }
  }

  return (
    <header className="ribbon" aria-label="A.I.D ribbon">
      <div className="ribbon-brand">
        <strong>A.I.D</strong>
        <span>local UI</span>
      </div>
      <div className="ribbon-main">
        <div className="ribbon-tabs" role="tablist" aria-label="Software" onKeyDown={onTabKey}>
          {RIBBON_TABS.map((item) => {
            const selected = item.id === current.id;
            return (
              <button
                key={item.id}
                ref={(node) => { tabRefs.current[item.id] = node; }}
                type="button"
                className="ribbon-tab"
                role="tab"
                id={`ribbon-tab-${item.id}`}
                aria-selected={selected}
                aria-controls={`ribbon-panel-${item.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setTab(item.id)}
              >
                {item.label}
              </button>
            );
          })}
        </div>
        <div
          className="ribbon-scroll"
          role="tabpanel"
          id={`ribbon-panel-${current.id}`}
          aria-labelledby={`ribbon-tab-${current.id}`}
          onKeyDown={onCommandKey}
        >
          {current.sections.map((section) => (
            <div className="ribbon-group" key={section.id} role="group" aria-label={section.label}>
              <div className="ribbon-commands">
                {section.commands.map((id) => {
                  const cmd = COMMANDS[id];
                  return (
                    <button
                      key={cmd.id}
                      ref={(node) => { cmdRefs.current[cmd.id] = node; }}
                      type="button"
                      className="ribbon-cmd"
                      data-cmd={cmd.id}
                      aria-pressed={active === cmd.id}
                      aria-label={cmd.label}
                      onClick={() => onCommand(cmd.id)}
                    >
                      {cmd.icon}
                      <span>{cmd.label}</span>
                    </button>
                  );
                })}
              </div>
              <div className="ribbon-group-label">{section.label}</div>
            </div>
          ))}
        </div>
      </div>
    </header>
  );
}
