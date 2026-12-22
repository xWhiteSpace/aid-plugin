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
      <path d="M8 5h11l5 5v17H8z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M19 5v5h5M12 16h8M12 21h8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </Svg>
  ),
  issues: (
    <Svg title="Issues">
      <circle cx="16" cy="16" r="10" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M16 11v6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="16" cy="21" r="1.4" fill="currentColor" />
    </Svg>
  ),
  projects: (
    <Svg title="Projects">
      <rect x="5" y="8" width="6" height="16" rx="1.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="13" y="8" width="6" height="16" rx="1.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="21" y="8" width="6" height="16" rx="1.5" fill="none" stroke="currentColor" strokeWidth="2" />
    </Svg>
  ),
  preview: (
    <Svg title="Preview">
      <rect x="5" y="8" width="22" height="16" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M5 20l6-5 4 4 4-3 8 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="12" cy="13" r="1.6" fill="currentColor" />
    </Svg>
  ),
  chat: (
    <Svg title="Chat">
      <path d="M6 7h20v13H13l-7 5V7z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    </Svg>
  ),
  plan: (
    <Svg title="Plan">
      <rect x="8" y="5" width="16" height="22" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M12 12h8M12 16h8M12 20h5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </Svg>
  ),
  team: (
    <Svg title="AI Team">
      <circle cx="12" cy="12" r="3.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="21" cy="13" r="3" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M5 24c1-4 4-6 7-6s6 2 7 6M17 24c.6-2.4 2.4-4 5-4 2.2 0 4 1.4 4.6 3.4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </Svg>
  ),
  hire: (
    <Svg title="Hire Engineer">
      <circle cx="13" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M5 25c1-4.5 4-7 8-7s7 2.5 8 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M23 11v8M19 15h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </Svg>
  ),
  edit: (
    <Svg title="Edit Engineer">
      <path d="M7 23l2.2-8.2L20 4l6 6-10.8 10.8L7 23z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M18 6l6 6" stroke="currentColor" strokeWidth="2" />
    </Svg>
  ),
  trash: (
    <Svg title="Delete Engineer">
      <path d="M8 10h16l-1.2 16H9.2L8 10zM6 10h20M12 10V7h8v3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    </Svg>
  ),
  hierarchy: (
    <Svg title="Hierarchy">
      <rect x="12" y="4" width="8" height="6" rx="1" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M16 10v4M8 14h16" stroke="currentColor" strokeWidth="2" />
      <rect x="4" y="18" width="8" height="6" rx="1" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="20" y="18" width="8" height="6" rx="1" fill="none" stroke="currentColor" strokeWidth="2" />
    </Svg>
  ),
  mic: (
    <Svg title="Voice">
      <rect x="13" y="6" width="6" height="12" rx="3" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M10 16a6 6 0 0012 0M16 22v4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </Svg>
  ),
};
