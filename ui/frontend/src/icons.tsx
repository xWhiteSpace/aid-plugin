import type { ReactElement, ReactNode } from "react";

function Svg({ children, title }: { children: ReactNode; title: string }): ReactElement {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <title>{title}</title>
      {children}
    </svg>
  );
}

export const icons = {
  repo: (
    <Svg title="Repository">
      <rect x="7" y="6" width="18" height="20" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M12 6v20M7 12h5" fill="none" stroke="currentColor" strokeWidth="2" />
    </Svg>
  ),
  issues: (
    <Svg title="Issues">
      <circle cx="16" cy="16" r="10" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="16" cy="16" r="3" fill="currentColor" />
    </Svg>
  ),
  projects: (
    <Svg title="Projects">
      <rect x="5" y="8" width="6" height="16" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="13" y="8" width="6" height="16" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="21" y="8" width="6" height="16" fill="none" stroke="currentColor" strokeWidth="2" />
    </Svg>
  ),
  preview: (
    <Svg title="Preview">
      <rect x="6" y="8" width="20" height="16" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M6 20l6-6 5 5 3-3 6 6" fill="none" stroke="currentColor" strokeWidth="2" />
    </Svg>
  ),
  chat: (
    <Svg title="Chat">
      <path d="M7 8h18v12H12l-5 4V8z" fill="none" stroke="currentColor" strokeWidth="2" />
    </Svg>
  ),
  plan: (
    <Svg title="Plan">
      <path d="M10 6h12v20H10z" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M13 12h6M13 16h6M13 20h4" stroke="currentColor" strokeWidth="2" />
    </Svg>
  ),
  team: (
    <Svg title="AI Team">
      <circle cx="16" cy="11" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M8 24c1-4 4-6 8-6s7 2 8 6" fill="none" stroke="currentColor" strokeWidth="2" />
    </Svg>
  ),
  hire: (
    <Svg title="Hire Engineer">
      <circle cx="14" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M6 24c1-4 4-6 8-6" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M22 14v8M18 18h8" stroke="currentColor" strokeWidth="2" />
    </Svg>
  ),
  edit: (
    <Svg title="Edit Engineer">
      <path d="M7 23l2-8 12-12 6 6-12 12-8 2z" fill="none" stroke="currentColor" strokeWidth="2" />
    </Svg>
  ),
  trash: (
    <Svg title="Delete Engineer">
      <path d="M8 10h16l-1 16H9L8 10zM6 10h20M12 10V7h8v3" fill="none" stroke="currentColor" strokeWidth="2" />
    </Svg>
  ),
  thread: (
    <Svg title="Thread">
      <circle cx="8" cy="16" r="3" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="16" cy="10" r="3" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="24" cy="16" r="3" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M11 16h2M19 12l3 3" fill="none" stroke="currentColor" strokeWidth="2" />
    </Svg>
  ),
  workspace: (
    <Svg title="Workspace">
      <rect x="5" y="7" width="22" height="18" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M9 13h8M9 18h12" fill="none" stroke="currentColor" strokeWidth="2" />
    </Svg>
  ),
  terminal: (
    <Svg title="Terminal">
      <rect x="5" y="7" width="22" height="18" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M9 13l4 3-4 3M15 19h8" fill="none" stroke="currentColor" strokeWidth="2" />
    </Svg>
  ),
  hierarchy: (
    <Svg title="Hierarchy">
      <rect x="12" y="4" width="8" height="6" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M16 10v4M8 14h16" stroke="currentColor" strokeWidth="2" />
      <rect x="4" y="18" width="8" height="6" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="20" y="18" width="8" height="6" fill="none" stroke="currentColor" strokeWidth="2" />
    </Svg>
  ),
  mic: (
    <Svg title="Voice">
      <rect x="13" y="6" width="6" height="12" rx="3" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M10 16a6 6 0 0012 0M16 22v4" fill="none" stroke="currentColor" strokeWidth="2" />
    </Svg>
  ),
};
