# Local A.I.D web UI — design record

Adept UI-design skill. One shell: ribbon, GitHub nav, center views, chat rail. Code must follow this record.

Confirmed stack (user-locked, all-free): TypeScript, React, Vite, `@xyflow/react` 13 + `@dagrejs/dagre` (MIT), `react-resizable-panels` Panels (MIT, the dockable layout — do not write a second one), Agno AgentOS + A2A Cards (Apache-2.0), GitHub Issues/Projects as source of truth. No JointJS+, no Control Plane Pro, no component kit. Icons are inline SVG. Chat prefers a local Cursor SDK endpoint when `AID_CURSOR_SDK_URL` is set; otherwise the same panel talks to AgentOS / a local stub.

## Layout

Ribbon on top, status on the bottom, and Panels between them. Panels are `react-resizable-panels`' `Workspace`: tabsets are blocks. Drag a tab onto an edge of another block to split, onto its tab list to stack, and drag the separator to resize. Collapse and Full sit on each block's toolbar. Full covers the other blocks; Restore puts them back. Ctrl+M (keyboard move) moves the focused tab. The arrangement is saved in `localStorage` key `aid-ui-workspace-v1`. Reset layout restores the default. No overlapping chrome except modal dialogs and floating blocks the user tears out.

| Region | Position | Role |
|---|---|---|
| Ribbon | Top, full width, 152px | Office ribbon: tab strip 32px, then that tab's groups only. Tabs are the softwares (GitHub, Cursor, AI Team Manager), separated the way File and Home are. A tab shows its sections (group label under the cluster, 1px separator). It does not show the other softwares. 32px icon, 11px name under the icon. A command focuses that block, or adds the tab back if it was closed. |
| Panels | Between ribbon and status, fills the rest | Blocks, not a fixed 3-column grid. Default (wide): GitHub 240px · center tabs · Chat 320px. Default (under 900px, only when nothing is saved): the same three blocks stacked. Center tabs: Projects (selected), Issues, Repository, Preview, Thread, Workspace, Hierarchy, AI Team. GitHub and Chat start collapsible. |
| Status | Bottom, 28px | Live vs stub: GitHub, Agno, A2A, chat adapter. Reset layout. |

Hidden until needed: Hire / Edit / Delete dialogs; confirm-delete; Preview file picker. A closed block comes back from its ribbon command. Side blocks collapse to their tab strip when the window is too narrow.

Primary vs supporting: the open blocks are the work. Ribbon focuses a block (and engineer CRUD). GitHub supplies source-of-truth context. Chat may cite visible issues. Any block can be resized, stacked, split, collapsed, or expanded to fill the panels.

Alignment: ribbon tabs left-aligned on the window chrome. The open tab's sections are left-aligned with 8px inner padding and 1px separators. Switching a tab only changes which sections are on the ribbon; it does not change the center. A command does. Panes share a 1px border. Density is compact (Office). No extra UI kit: the control is the Office tab → group → command ribbon, not a new bar.

## Visual hierarchy

1. Selected software tab, its pressed command, and the center title (what you are looking at).
2. Center content (board, chart, preview).
3. Selected GitHub issue in the left nav and issue chips in chat.
4. Status text and muted group labels.

One primary action per view: Projects → open issue; Thread → open an item drawer; Workspace → save the canvas; Hierarchy → rewire or place a node; AI Team → Hire Engineer (graph); Chat → Send; Preview → Open file; Terminal → type in the shell.

Size, weight, position: ribbon icons 32px, command labels 11px/400, group labels 11px/600. Center title 20px/600. Body 13px/400. Status 11px.

## Spacing and type scale

Spacing: 4 / 8 / 12 / 16 / 24 / 32 (`--s1` … `--s5`). Ribbon height 152: tab strip 32 plus command band 120 (icon 32, wrapped command name, group label). Default GitHub block 240px, default Chat block 320px; both are starting sizes inside Panels, not fixed columns. Status 28. Card padding 12, list row 32 tall, dialog padding 24. Ribbon tab hit target is at least 32px tall. Ribbon command hit target 76×80. Block toolbar buttons are at least 24px.

Type (`Segoe UI`, `system-ui`, sans-serif):

| Token | Size | Line | Weight | Use |
|---|---|---|---|---|
| caption | 11 | 16 | 400 | ribbon command name, status, chips |
| group | 11 | 16 | 600 | ribbon group label |
| body | 13 | 20 | 400 | lists, chat, forms |
| subtitle | 16 | 24 | 600 | pane titles, dialog titles |
| title | 20 | 28 | 600 | center heading |

Do not sprinkle ad-hoc pixels outside this scale and the ribbon/nav/rail constants.

## Colour and contrast

Light Microsoft Fluent chrome. Target WCAG 2.2 AA (4.5:1 text, 3:1 UI).

| Token | Value | On | Ratio (target) |
|---|---|---|---|
| `--ink` | `#1A1A1A` | `--bg-pane` `#FFFFFF` | 16.1:1 |
| `--muted` | `#5C5C5C` | `#FFFFFF` | 7.0:1 |
| `--bg-app` | `#F3F3F3` | — | — |
| `--bg-ribbon` | `#FAFAFA` | — | — |
| `--line` | `#C8C8C8` | — | 3.0:1 UI vs white |
| `--accent` | `#0A5EA8` | white text `#FFFFFF` | 6.3:1 |
| `--accent-soft` | `#DEECF9` | `--ink` | 12:1 |
| `--danger` | `#C42B1C` | white | 5.5:1 |
| `--success` | `#0B6A0B` | white | 6.3:1 |
| `--focus` | `#0A5EA8` 2px solid, 2px offset | any | 3:1 UI |
| `--disabled` | `#8A8A8A` on `#F3F3F3` plus not-allowed cursor | — | not colour-only |
| kind USR | bar `#5C2E91` | — | |
| kind REQ | bar `#0A5EA8` | — | |
| kind FNC | bar `#0B6A0B` | — | |
| kind CMP | bar `#CA5010` | — | |
| kind UNT | bar `#038387` | — | |
| kind TST | bar `#C42B1C` | — | |

Selected software tab: `--bg-ribbon` fill joined to the command band, `--accent` label, weight 600, `--accent` 2px bottom bar, `aria-selected`. Other tabs: `--ink` on `--bg-app`. Selected ribbon command: `--accent-soft` fill, `--accent` 2px bottom bar, `--ink` label. Hover: `#EBEBEB`. Do not encode selection by colour alone (aria-selected / aria-pressed / aria-current).

## Every state

| State | What the user sees and can do |
|---|---|
| empty | Left nav: “No issues in this repository” + how to set token. Center Projects: empty columns with “No cards”. Hierarchy: “Hire an engineer or load GitHub issues”. Chat: “Ask about a visible issue. Drop an issue here.” Preview: “Open a chart, image, PDF, or HTML.” |
| loading | Pane skeleton stripes; ribbon stays clickable; Send disabled with “Sending”. Status shows “Loading GitHub…”. |
| error | Banner in the pane: message + Retry. Chat shows a failed bubble with Retry. Dialogs keep the form. |
| hover | Ribbon/list rows `#EBEBEB`. Org nodes get a 1px `--accent` outline. |
| focus | 2px `--focus` ring on every control; not colour-only. |
| disabled | `--disabled` ink, 0.5 opacity, `not-allowed`. Plugin agents cannot be deleted; Delete explains why. Mic disabled when Speech Recognition is missing. |
| selected | Software tab `aria-selected`. Ribbon command `aria-pressed`. Nav `aria-current`. Org node accent outline + selected class. |
| offline/stub | Status: “GitHub stub”, “Agno stub”, “Chat local”. Demo data is labelled Stub in the center title. |
| dirty | Hire/Edit Save enabled only when id+name are non-empty. |
| drop-target | Composer dashed `--accent` outline while dragging an issue. |

## Keyboard and accessibility

Tab order: the selected software tab, then that tab's commands left to right, then left nav, center, chat (model, mode, composer, send). Other software tabs are not tab stops (Left/Right moves them). Dialogs trap focus; first field focused on open; Escape closes; return focus to the command that opened it.

- Enter on a ribbon command activates it. Choosing a software tab does not.
- Left/Right on the tab strip changes software and shows only that tab's sections. Home/End go to the first/last software. Down moves into the first command of the open tab.
- Left/Right on a command move within the open tab only (across its sections). Home/End go to the first/last command on that tab. Up returns to the software tab. Arrows move focus; they do not run the command.
- Left nav: Up/Down between issues; Enter opens the Issues block.
- Panels tabs: arrow keys move between tabs in a block. Ctrl+M starts moving the focused tab; arrow keys pick the drop target, Enter drops it, Escape cancels. Delete or Backspace closes the focused tab.
- Org chart: Tab to a node, Enter selects. Delete on a selected edge disconnects it. Delete on a selected hired role is not global (use ribbon Delete Engineer).
- Chat: Enter sends, Shift+Enter newline. Drop or button inserts `#123` refs. Voice: Space on Mic starts/stops; result goes to the composer, never auto-sends.
- Live region `polite` on status and new assistant messages.
- Icons have `aria-label`. Meaningful images have alt. Kind colour is paired with the letters USR/REQ/FNC/CMP/UNT/TST.
- Hit targets ≥ 32px in the ribbon, ≥ 24px elsewhere.

Do not rely on pointer-only gestures: every drag-drop has an “Insert issue” control.

## Responsive breakpoints

| Width | Layout |
|---|---|
| ≥1280 | Ribbon full; the open software's sections fit. Default Panels: GitHub 240, center flex, Chat 320, side by side. |
| 900–1279 | Same default arrangement; blocks shrink with the window. The open tab's sections scroll-x. Tabs stay on one strip and scroll if needed. |
| <900 | First visit (no saved layout): GitHub, center, and Chat stacked. A saved layout is kept; collapsible side blocks collapse when they do not fit. The open tab's sections scroll horizontally; status wraps. Every software stays reachable from the tab strip. All commands reopen a closed block. |

## Cursor / chat

Composer, thread, Plan/Chat toggle, model select, mic (Web Speech API, free), speak-last (speechSynthesis). Issue refs from visible GitHub issues. Adapter order: Cursor SDK URL → Agno AgentOS run → local stub. The panel is the same in all three; only the transport changes.

## Preview

HTML files and issue bodies that contain markup open in the Preview iframe. The iframe is sandboxed with no `allow-scripts` and no `allow-same-origin`, so scripts in the preview do not run. Markup and CSS still render. Images and PDFs keep their existing viewers.

## Terminal

The terminal panel is off by default. The user turns it on for the session. A plain shell always works. Cursor CLI is preferred and never required. OpenCode is the fallback. If Cursor CLI is missing, the panel shows “Cursor CLI is not installed. The Cursor app does not include it.” with the install command to copy. The UI never installs a CLI. The API and terminal WebSocket accept only the UI’s own origin and Host. A session token is required on writes and as the first WebSocket message, not in the URL. The server listens on loopback only. Programs come from a short list and start without a shell string. Text from GitHub is never typed into the terminal without the user pressing Enter. Responses send a strict content security policy. Child processes end when the panel closes. One terminal runs at a time. The child does not receive `GITHUB_TOKEN` unless the user allows it.

## Shared canvas

Hierarchy, AI Team, digital thread, and workspace render through one dark React Flow 13 canvas (`forceColorMode="dark"`). It shows a dotted background, zoom controls, a minimap, and the React Flow label. Node and edge changes apply with `changes.applyTo`. Styles from `@xyflow/react` sit in the `xyflow` CSS layer.

## Digital thread

The Thread tab reads `GET /api/thread` from the SQLite index at `.aid/cache/index.sqlite`. One lane per stage. Filters, property drawers, and flow highlighting. Click an item to keep the path that led to it and the path that came from it bright. Relationship editing writes drafts, then Save. User links and hides live in `.aid/relationships.jsonl`.

## Workspace

The Workspace tab holds notes, items, files, and groups. A saved canvas is a JSON Canvas 1.0 file in `.aid/canvases/`. A line between two AID items is a real relationship. A line that touches a note is drawing only.

## Org / hierarchy

The shared dark canvas plus Dagre on an infinite dotted grid. The small React Flow label stays visible on the canvas. The view toggle lays the same tree top to bottom or left to right. Department = team node; role = engineer node (plugin `agents/*.md` or hired); reporting = one parent edge, rewired live by dragging a handle or dragging the edge onto a new node; Delete on a selected edge disconnects it. A deliverable hangs off a role and is tagged with a GitHub issue number + V-model kind (USR, REQ, FNC, CMP, UNT, TST). Structure is `.aid/hierarchy.json`. Dragged positions are saved in `.aid/canvases/hierarchy.layout.json`. Nested teams are refused. The React Flow attribution stays visible.

## AI Team (center)

Not a card grid and not A2A JSON. The same shared dark canvas (MIT stack, no JointJS+). The small React Flow label stays visible on the canvas:

- Agent node (240×112): **name** (subtitle 16/600), **role** (engineer id, caption), **department** (caption muted), **deliverable kinds** as USR/REQ/FNC/CMP/UNT/TST pills (letters + colour bar, not colour-only). Hire/Edit/Delete use `engineerId`, not the displayed role string.
- Department and root nodes (caption/subtitle) with hierarchy **edges** (root → department → agent).
- Layout is a row-major cluster grid (3 department columns, agents stacked only under their department). Nodes do not overlap. Initial viewport is zoom 0.85 pinned to the A.I.D root so names stay ≥13px; pan down for later rows.
- Hire: toolbar + empty state. Edit: double-click agent or node Edit. Delete: node Delete on hired agents only (plugin agents disabled with reason). Ribbon Hire/Edit/Delete still open the same dialogs. Selected agent is `aria-selected` plus accent outline.
- Empty: “No engineers. Hire one to extend the plugin team.” Loading: skeleton in the pane. Error: banner + Retry.

## Safari

Bind loopback on **127.0.0.1 and ::1** so `http://127.0.0.1:7777/aid-ui` and `http://localhost:7777/aid-ui` both work (Safari often resolves localhost to IPv6). No Chrome-only APIs: drag-drop uses `text/plain`; Speech Recognition uses `webkitSpeechRecognition` when needed; height uses `%` with `dvh` fallback; `-webkit-user-select` / `-webkit-appearance` on graph and form controls. Flex `gap` and CSS grid only (Safari 14.1+). No `:has()`-only layout, no `oklch`, no File System Access API.
