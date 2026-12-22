import type { KeyboardEvent } from "react";
import { icons } from "../icons";
import type { RibbonCommand } from "../types";

type Cmd = {
  id: RibbonCommand;
  label: string;
  icon: (typeof icons)[keyof typeof icons];
};

const GROUPS: { id: string; label: string; commands: Cmd[] }[] = [
  {
    id: "github",
    label: "GitHub",
    commands: [
      { id: "repository", label: "Repository", icon: icons.repo },
      { id: "issues", label: "Issues", icon: icons.issues },
      { id: "projects", label: "Projects", icon: icons.projects },
      { id: "preview", label: "Preview", icon: icons.preview },
    ],
  },
  {
    id: "cursor",
    label: "Cursor",
    commands: [
      { id: "chat", label: "Chat", icon: icons.chat },
      { id: "plan", label: "Plan", icon: icons.plan },
    ],
  },
  {
    id: "team",
    label: "AI Team Manager",
    commands: [
      { id: "team", label: "AI Team", icon: icons.team },
      { id: "hire", label: "Hire Engineer", icon: icons.hire },
      { id: "edit", label: "Edit Engineer", icon: icons.edit },
      { id: "delete", label: "Delete Engineer", icon: icons.trash },
      { id: "hierarchy", label: "Hierarchy", icon: icons.hierarchy },
    ],
  },
];

const FLAT = GROUPS.flatMap((g) => g.commands);

type Props = {
  active: RibbonCommand;
  onCommand: (id: RibbonCommand) => void;
};

export function Ribbon({ active, onCommand }: Props) {
  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    const ids = FLAT.map((c) => c.id);
    const index = ids.indexOf(active);
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      onCommand(ids[(index + 1) % ids.length]);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      onCommand(ids[(index - 1 + ids.length) % ids.length]);
    } else if (event.key === "Home") {
      event.preventDefault();
      onCommand(ids[0]);
    } else if (event.key === "End") {
      event.preventDefault();
      onCommand(ids[ids.length - 1]);
    }
  }

  return (
    <header className="ribbon" role="toolbar" aria-label="A.I.D ribbon" onKeyDown={onKey}>
      <div className="ribbon-brand">
        <strong>A.I.D</strong>
        <span>local UI</span>
      </div>
      <div className="ribbon-scroll">
        {GROUPS.map((group) => (
          <div className="ribbon-group" key={group.id} role="group" aria-label={group.label}>
            <div className="ribbon-commands">
              {group.commands.map((cmd) => (
                <button
                  key={cmd.id}
                  type="button"
                  className="ribbon-cmd"
                  aria-pressed={active === cmd.id}
                  aria-label={cmd.label}
                  onClick={() => onCommand(cmd.id)}
                >
                  {cmd.icon}
                  <span>{cmd.label}</span>
                </button>
              ))}
            </div>
            <div className="ribbon-group-label">{group.label}</div>
          </div>
        ))}
      </div>
    </header>
  );
}
